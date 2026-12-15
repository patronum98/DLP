/**
 * Deciding what a sync does, given this phone's records, the rows the server changed since the
 * last sync, and what both sides held then. Pure (tested); src/lib/cloud.ts talks to the server.
 *
 * Each AsyncStorage key is one server row. A side "changed" a key when its value differs from the
 * one both sides agreed on at the last sync (kept as a hash). Changed on one side: the other side
 * takes it. Changed on both: lists and days are merged item by item, anything else keeps this phone's.
 */
import { CAL_PREFIX } from './calendarMap';

export type RemoteRow = { key: string; value: string | null; updated_at: string };
export type SyncState = { user: string; cursor: string | null; hashes: Record<string, string> };
export type SyncPlan = {
  /** Values to store on this phone; null removes the key. */
  writes: Record<string, string | null>;
  /** Rows to send to the server; a null value marks a deletion. */
  pushes: { key: string; value: string | null }[];
  state: SyncState;
};

/** Keys about this phone (its permissions, its calendars, its alert times), not the person's records. */
const LOCAL_KEYS = new Set(['notify:tap', 'backup:last', 'welcome:done', 'calendar', 'settings', 'notify']);
export const isShared = (key: string) => !LOCAL_KEYS.has(key) && !key.startsWith('sync:') && !key.startsWith('sb-');

const isDay = (key: string) => key.startsWith('day:');
const parse = (s: string): any => {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
};

/**
 * What the server holds for a key. Plans imported from this phone's calendar stay on the phone:
 * every phone reads its own calendar, and the ids differ from phone to phone.
 */
export function toShared(key: string, raw: string): string {
  if (!isDay(key)) return raw;
  const d = parse(raw);
  if (!d || !Array.isArray(d.plan) || !d.plan.some((x: any) => String(x?.id).startsWith(CAL_PREFIX))) return raw;
  return JSON.stringify({ ...d, plan: d.plan.filter((x: any) => !String(x?.id).startsWith(CAL_PREFIX)) });
}

/** The server's value with this phone's calendar plans put back in. */
export function withLocal(key: string, shared: string, localRaw: string | undefined): string {
  if (!isDay(key) || !localRaw) return shared;
  const mine = parse(localRaw)?.plan?.filter?.((x: any) => String(x?.id).startsWith(CAL_PREFIX)) ?? [];
  const d = parse(shared);
  if (!mine.length || !d || typeof d !== 'object') return shared;
  return JSON.stringify({ ...d, plan: [...(Array.isArray(d.plan) ? d.plan : []), ...mine] });
}

/** FNV-1a, enough to tell whether a value changed since the last sync. */
export function hash(s: string | null): string {
  if (s == null) return '-';
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}.${s.length}`;
}

const hasIds = (a: unknown): a is { id: string }[] => Array.isArray(a) && a.every((x) => x && typeof x === 'object' && typeof (x as any).id === 'string');

/** Both lists' items, this phone's version of an item both have. */
function unionById<T extends { id: string }>(mine: T[], theirs: T[]): T[] {
  const ids = new Set(mine.map((x) => x.id));
  return [...mine, ...theirs.filter((x) => !ids.has(x.id))];
}

/** A key changed on both sides. Deleted on one side and edited on the other keeps the edit. */
export function mergeValues(key: string, mine: string | null, theirs: string | null): string | null {
  if (mine == null) return theirs;
  if (theirs == null || mine === theirs) return mine;
  const a = parse(mine);
  const b = parse(theirs);
  if (hasIds(a) && hasIds(b)) return JSON.stringify(unionById(a, b));
  if (isDay(key) && a && b && typeof a === 'object' && typeof b === 'object') {
    const out: any = { ...b, ...a };
    for (const k of ['plan', 'act', 'phone']) if (hasIds(a[k]) && hasIds(b[k])) out[k] = unionById(a[k], b[k]);
    out.dismissed = [...new Set([...(a.dismissed ?? []), ...(b.dismissed ?? [])])];
    out.checks = { ...b.checks, ...a.checks };
    out.overrides = { ...b.overrides, ...a.overrides };
    for (const k of ['memo', 'diary']) out[k] = a[k] || b[k] || '';
    return JSON.stringify(out);
  }
  return mine;
}

export function planSync(local: Record<string, string>, remote: RemoteRow[], prev: SyncState): SyncPlan {
  const writes: SyncPlan['writes'] = {};
  const pushes: SyncPlan['pushes'] = [];
  const hashes = { ...prev.hashes };
  let cursor = prev.cursor;
  const rows = new Map<string, RemoteRow>();
  for (const r of remote) {
    if (!isShared(r.key)) continue;
    rows.set(r.key, r);
    if (!cursor || r.updated_at > cursor) cursor = r.updated_at;
  }
  const keys = new Set([...Object.keys(local).filter(isShared), ...rows.keys(), ...Object.keys(prev.hashes)]);

  for (const key of keys) {
    const mine = local[key] != null ? toShared(key, local[key]) : null;
    const agreed = prev.hashes[key] ?? hash(null);
    const changedHere = hash(mine) !== agreed;
    const row = rows.get(key);
    if (row && row.value === mine) {
      // Both sides already hold the same value.
      hashes[key] = hash(mine);
      continue;
    }
    // A row that comes back from the last sync's own push, or that holds what was agreed, is no change there.
    const changedThere = !!row && hash(row.value) !== agreed;

    if (changedThere && !changedHere) {
      writes[key] = row!.value == null ? null : withLocal(key, row!.value, local[key]);
      hashes[key] = hash(row!.value);
    } else if (changedThere && changedHere) {
      const merged = mergeValues(key, mine, row!.value);
      if (merged !== row!.value) pushes.push({ key, value: merged });
      if (merged !== mine) writes[key] = merged == null ? null : withLocal(key, merged, local[key]);
      hashes[key] = hash(merged);
    } else if (changedHere) {
      pushes.push({ key, value: mine });
      hashes[key] = hash(mine);
    }
    if (hashes[key] === hash(null)) delete hashes[key];
  }
  return { writes, pushes, state: { user: prev.user, cursor, hashes } };
}
