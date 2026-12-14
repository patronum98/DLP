/**
 * Reads the phone's calendars (Google, Samsung … anything the phone's calendar app shows; a Google
 * account signed in on the phone brings its calendars along) and keeps their timed events as plans.
 * One way: changes made here do not go back to those calendars.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { CAL_PREFIX, eventsToItems, mergeCalendar, type CalInfo } from './calendarMap';
import { loadDay, saveDay } from './store';
import { addDays, fromYmd, today } from './time';
import type { Item } from './types';

export const canCalendar = Platform.OS !== 'web';
const KEY = 'calendar';
/** Days looked at around today: a fortnight back, two months ahead. */
const BACK = 14;
const AHEAD = 60;

export type CalSettings = { ids: string[] };
let cached: CalSettings | null = null;
const listeners = new Set<(s: CalSettings) => void>();

export async function loadCal(): Promise<CalSettings> {
  if (cached) return cached;
  try {
    const v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}');
    cached = { ids: Array.isArray(v.ids) ? v.ids.filter((x: unknown) => typeof x === 'string') : [] };
  } catch {
    cached = { ids: [] };
  }
  return cached;
}

export async function saveCal(s: CalSettings) {
  cached = s;
  listeners.forEach((fn) => fn(s));
  await AsyncStorage.setItem(KEY, JSON.stringify(s));
  calendarSyncSoon();
}

export function useCal() {
  const [s, setS] = useState<CalSettings>(cached ?? { ids: [] });
  useEffect(() => {
    let live = true;
    loadCal().then((v) => live && setS(v));
    const fn = (v: CalSettings) => live && setS(v);
    listeners.add(fn);
    return () => {
      live = false;
      listeners.delete(fn);
    };
  }, []);
  return s;
}

export async function calPermission(): Promise<'granted' | 'denied' | 'ask'> {
  if (!canCalendar) return 'denied';
  const p = await Calendar.getCalendarPermissions();
  return p.granted ? 'granted' : p.canAskAgain ? 'ask' : 'denied';
}

export async function askCalendar() {
  if (!canCalendar) return false;
  return (await Calendar.requestCalendarPermissions()).granted;
}

export type PhoneCalendar = { id: string; title: string; color?: string; account: string };

/** The calendars the phone shows, grouped by account (a Google address, "Samsung account", "내 휴대폰" …). */
export async function phoneCalendars(): Promise<PhoneCalendar[]> {
  const list = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  return list
    .map((x) => ({ id: x.id, title: x.title, color: x.color, account: x.source?.name || x.ownerAccount || '휴대폰' }))
    .sort((a, b) => a.account.localeCompare(b.account) || a.title.localeCompare(b.title));
}

/** Imports the chosen calendars' events around today; returns how many plans they gave. */
export async function syncCalendar(): Promise<number> {
  const { ids } = await loadCal();
  const t = today();
  const from = addDays(t, -BACK);
  const to = addDays(t, AHEAD + 1);
  const granted = canCalendar && (await calPermission()) === 'granted';
  const cals: Record<string, CalInfo> = {};
  let byDate = new Map<string, Item[]>();
  if (granted && ids.length) {
    for (const c of await phoneCalendars()) cals[c.id] = { title: c.title, color: c.color };
    const live = ids.filter((id) => cals[id]);
    const events = live.length ? await Calendar.listEvents(live, fromYmd(from), fromYmd(to)) : [];
    byDate = eventsToItems(events, cals);
  } else if (granted || !ids.length) {
    // Nothing chosen: clear what was imported before.
  } else return 0; // Permission was taken away: leave the plans as they are.

  // Days with new events, and days that held imported plans before (an event may be gone).
  const dates = new Set(byDate.keys());
  for (const k of await AsyncStorage.getAllKeys()) {
    const date = k.slice(4);
    if (k.startsWith('day:') && date >= from && date < to) {
      const d = await loadDay(date);
      if (d.plan.some((x) => x.id.startsWith(CAL_PREFIX))) dates.add(date);
    }
  }
  let n = 0;
  for (const date of dates) {
    const items = byDate.get(date) ?? [];
    n += items.length;
    const next = mergeCalendar(await loadDay(date), items);
    if (next) await saveDay(date, next);
  }
  return n;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
export function calendarSyncSoon() {
  if (!canCalendar) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (running) return calendarSyncSoon();
    running = true;
    await syncCalendar().catch(() => 0);
    running = false;
  }, 600);
}

/** At the app's root: imports on start and whenever the app comes back to the front. */
export function useCalendarSync() {
  useEffect(() => {
    if (!canCalendar) return;
    calendarSyncSoon();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && calendarSyncSoon());
    return () => sub.remove();
  }, []);
}
