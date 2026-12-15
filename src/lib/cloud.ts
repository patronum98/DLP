/**
 * Sync between phones (Android and iPhone) through a Supabase project, for people who sign in.
 * Signing in is optional: without it the app works as before, on this phone only.
 * Sign-in is a 6-digit code sent by email, so no password is kept and no Google/Apple setup is needed.
 * Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY (the project's public anon key) at build
 * time; the table and its access rules are in supabase/schema.sql. Without them `cloudReady` is false.
 */
import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { isShared, planSync, type RemoteRow, type SyncState } from './cloudPlan';
import { reloadNotify } from './notify';
import { onAnyDayChange, reloadDays, reloadReflections } from './store';
import { onListChange, reloadLists } from './todos';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY;
export const cloudReady = !!(URL && KEY);

const TABLE = 'haru_kv';
const STATE = 'sync:state';
const PAGE = 1000;

let sb: SupabaseClient | null = null;
function client() {
  if (!cloudReady) throw new Error('동기화 서버가 연결되지 않은 버전이에요.');
  sb ??= createClient(URL!, KEY!, { auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  return sb;
}

/* ---------- what the settings card shows ---------- */

export type CloudStatus = { email: string | null; busy: boolean; last: string | null; error: string };
let status: CloudStatus = { email: null, busy: false, last: null, error: '' };
const listeners = new Set<(s: CloudStatus) => void>();
function setStatus(p: Partial<CloudStatus>) {
  status = { ...status, ...p };
  listeners.forEach((fn) => fn(status));
}
export function useCloud() {
  const [s, setS] = useState(status);
  useEffect(() => {
    listeners.add(setS);
    setS(status);
    return () => void listeners.delete(setS);
  }, []);
  return s;
}

/* ---------- signing in ---------- */

const plain = (e: unknown, fallback: string) => {
  const m = e instanceof Error ? e.message : '';
  if (/rate limit|too many/i.test(m)) return '요청이 너무 잦아요. 잠시 뒤 다시 해 주세요.';
  if (/expired|invalid/i.test(m)) return '코드가 맞지 않거나 시간이 지났어요. 코드를 다시 받아 주세요.';
  if (/network|fetch/i.test(m)) return '인터넷에 연결되지 않았어요.';
  return fallback;
};

/** Emails a 6-digit sign-in code. A new address gets an account. */
export async function sendCode(email: string) {
  const { error } = await client().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw new Error(plain(error, '코드를 보내지 못했어요.'));
}

export async function verifyCode(email: string, code: string) {
  const { data, error } = await client().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  if (error || !data.session) throw new Error(plain(error, '로그인하지 못했어요.'));
  setStatus({ email: data.session.user.email ?? email, error: '' });
  await syncNow();
}

/** Stops syncing on this phone. The records here stay. */
export async function signOut() {
  await client().auth.signOut({ scope: 'local' });
  await AsyncStorage.removeItem(STATE);
  setStatus({ email: null, last: null, error: '' });
}

/** Deletes the account and everything stored on the server. The records on this phone stay. */
export async function deleteAccount() {
  const { error } = await client().rpc('delete_my_account');
  if (error) throw new Error(plain(error, '계정을 삭제하지 못했어요.'));
  await signOut();
}

/* ---------- syncing ---------- */

async function loadState(user: string): Promise<SyncState> {
  try {
    const s = JSON.parse((await AsyncStorage.getItem(STATE)) ?? 'null') as SyncState | null;
    if (s && s.user === user) return s;
  } catch {
    // Unreadable state: start over, which merges both sides.
  }
  return { user, cursor: null, hashes: {} };
}

async function pull(since: string | null): Promise<RemoteRow[]> {
  const out: RemoteRow[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = client()
      .from(TABLE)
      .select('key,value,updated_at')
      .order('updated_at')
      .order('key')
      .range(from, from + PAGE - 1);
    // A minute of overlap, so a row saved by another phone while this one was pulling is not missed.
    if (since) q = q.gt('updated_at', new Date(Date.parse(since.replace(/(\.\d{3})\d+/, '$1')) - 60_000).toISOString());
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data as RemoteRow[]));
    if (!data || data.length < PAGE) return out;
  }
}

async function run() {
  const { data } = await client().auth.getSession();
  const session = data.session;
  if (!session) return setStatus({ email: null });
  setStatus({ email: session.user.email ?? null, busy: true, error: '' });
  try {
    const prev = await loadState(session.user.id);
    const remote = await pull(prev.cursor);
    const keys = (await AsyncStorage.getAllKeys()).filter(isShared);
    const local: Record<string, string> = {};
    for (const [k, v] of await AsyncStorage.multiGet(keys)) if (v != null) local[k] = v;

    const plan = planSync(local, remote, prev);
    const set = Object.entries(plan.writes).filter((e): e is [string, string] => e[1] != null);
    const gone = Object.keys(plan.writes).filter((k) => plan.writes[k] == null);
    if (set.length) await AsyncStorage.multiSet(set);
    if (gone.length) await AsyncStorage.multiRemove(gone);
    for (let i = 0; i < plan.pushes.length; i += 200) {
      const rows = plan.pushes.slice(i, i + 200).map((p) => ({ user_id: session.user.id, key: p.key, value: p.value }));
      const { error } = await client().from(TABLE).upsert(rows, { onConflict: 'user_id,key' });
      if (error) throw error;
    }
    await AsyncStorage.setItem(STATE, JSON.stringify(plan.state));
    if (set.length || gone.length) {
      reloadReflections();
      await Promise.all([reloadDays(), reloadLists(), reloadNotify()]);
    }
    setStatus({ last: new Date().toISOString() });
  } catch (e) {
    setStatus({ error: plain(e, '동기화하지 못했어요. 잠시 뒤 다시 해 볼게요.') });
  } finally {
    setStatus({ busy: false });
  }
}

let running: Promise<void> | null = null;
let again = false;
/** One sync at a time; a request while one runs makes one more run after it. */
export function syncNow(): Promise<void> {
  if (!cloudReady) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = run().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return running;
}

let timer: ReturnType<typeof setTimeout> | undefined;
const soon = () => {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 5000);
};

/** In _layout: sync at start, when the app comes back, and a few seconds after records change. */
export function useCloudSync() {
  useEffect(() => {
    if (!cloudReady) return;
    const auth = client().auth;
    void syncNow();
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        auth.startAutoRefresh();
        void syncNow();
      } else auth.stopAutoRefresh();
    });
    const offs = [onAnyDayChange(soon), onListChange('todos', soon), onListChange('goals', soon), onListChange('donts', soon)];
    return () => {
      app.remove();
      offs.forEach((off) => off());
      clearTimeout(timer);
    };
  }, []);
}
