import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { emptyReflection, type Reflection } from './period';
import { emptyDay, type Day, type Item } from './types';

/**
 * Everything stays on the phone, in AsyncStorage: one key per day, plus settings.
 * A tiny in-memory cache with listeners lets every screen see the same day.
 */
const cache = new Map<string, Day>();
const listeners = new Map<string, Set<(d: Day) => void>>();
const dayKey = (date: string) => `day:${date}`;

function normalize(v: unknown): Day {
  const d = emptyDay();
  if (!v || typeof v !== 'object') return d;
  const o = v as Partial<Day>;
  for (const k of ['plan', 'act', 'phone'] as const) {
    d[k] = Array.isArray(o[k]) ? o[k]!.filter((x) => x && typeof x.s === 'number' && typeof x.e === 'number') : [];
  }
  d.memo = typeof o.memo === 'string' ? o.memo : '';
  d.diary = typeof o.diary === 'string' ? o.diary : '';
  d.checks = o.checks && typeof o.checks === 'object' ? o.checks : {};
  d.dismissed = Array.isArray(o.dismissed) ? o.dismissed : [];
  d.overrides = o.overrides && typeof o.overrides === 'object' ? o.overrides : {};
  if (typeof o.aiEval === 'string') d.aiEval = o.aiEval;
  if (o.portrait && typeof o.portrait === 'object') d.portrait = o.portrait;
  return d;
}

export async function loadDay(date: string): Promise<Day> {
  const hit = cache.get(date);
  if (hit) return hit;
  let d = emptyDay();
  try {
    const raw = await AsyncStorage.getItem(dayKey(date));
    if (raw) d = normalize(JSON.parse(raw));
  } catch {
    // Unreadable storage: start the day empty rather than crash.
  }
  cache.set(date, d);
  return d;
}

export async function saveDay(date: string, d: Day) {
  cache.set(date, d);
  listeners.get(date)?.forEach((fn) => fn(d));
  await AsyncStorage.setItem(dayKey(date), JSON.stringify(d));
  anyChange.forEach((fn) => fn());
}

/** After a restore: forget cached days and show every open screen the stored ones. */
export async function reloadDays() {
  cache.clear();
  for (const [date, fns] of listeners) {
    const d = await loadDay(date);
    fns.forEach((fn) => fn(d));
  }
  anyChange.forEach((fn) => fn());
}

/* ---------- days with a schedule (the dots on the calendars) ---------- */

const anyChange = new Set<() => void>();
/** Called after any day is saved. */
export function onAnyDayChange(fn: () => void) {
  anyChange.add(fn);
  return () => void anyChange.delete(fn);
}

/**
 * Dates that have at least one plan item. Only schedules count: opening a day, or the automatic
 * location and screen-time records, do not mark it.
 */
export async function scheduledDays(): Promise<Set<string>> {
  const out = new Set<string>();
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('day:'));
    for (const [k, raw] of await AsyncStorage.multiGet(keys)) {
      const date = k.slice(4);
      const d = cache.get(date) ?? (raw ? normalize(JSON.parse(raw)) : null);
      if (d && d.plan.length) out.add(date);
    }
  } catch {
    // Unreadable storage: show no dots rather than crash.
  }
  return out;
}

/** scheduledDays(), refreshed whenever any day is saved. */
export function useScheduledDays() {
  const [days, setDays] = useState<Set<string>>(new Set());
  useEffect(() => {
    let live = true;
    const load = () => void scheduledDays().then((d) => live && setDays(d));
    load();
    anyChange.add(load);
    return () => {
      live = false;
      anyChange.delete(load);
    };
  }, []);
  return days;
}

export async function updateDay(date: string, fn: (d: Day) => Day | void) {
  const cur = structuredClone(await loadDay(date));
  const next = fn(cur) ?? cur;
  await saveDay(date, next);
  return next;
}

/** The day for a date, kept current across screens. */
export function useDay(date: string) {
  const [day, setDay] = useState<Day>(() => cache.get(date) ?? emptyDay());
  useEffect(() => {
    let live = true;
    loadDay(date).then((d) => live && setDay(d));
    const set = listeners.get(date) ?? new Set();
    const fn = (d: Day) => live && setDay(d);
    set.add(fn);
    listeners.set(date, set);
    return () => {
      live = false;
      set.delete(fn);
    };
  }, [date]);
  const update = useCallback((fn: (d: Day) => Day | void) => updateDay(date, fn), [date]);
  return [day, update] as const;
}

/* ---------- settings ---------- */

export type SavedPlace = { id: string; name: string; lat: number; lon: number; radius: number };

export type Settings = {
  locationOn: boolean;
  places: SavedPlace[];
};

const SETTINGS = 'settings';
const defaults: Settings = { locationOn: false, places: [] };

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS);
    return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
  } catch {
    return defaults;
  }
}

export async function saveSettings(s: Settings) {
  await AsyncStorage.setItem(SETTINGS, JSON.stringify(s));
}

/** The plan items of each given date, refreshed whenever any day is saved (for the full-screen calendar). */
export function usePlansFor(dates: string[]) {
  const [plans, setPlans] = useState<Record<string, Item[]>>({});
  const key = dates.join(',');
  useEffect(() => {
    let live = true;
    const load = async () => {
      const out: Record<string, Item[]> = {};
      const missing = dates.filter((d) => !cache.has(d));
      try {
        for (const [k, raw] of await AsyncStorage.multiGet(missing.map(dayKey))) if (raw) cache.set(k.slice(4), normalize(JSON.parse(raw)));
      } catch {
        // Unreadable storage: show the days without plans.
      }
      for (const d of dates) {
        const day = cache.get(d);
        if (day?.plan.length) out[d] = [...day.plan].sort((a, b) => a.s - b.s);
      }
      if (live) setPlans(out);
    };
    void load();
    anyChange.add(load);
    return () => {
      live = false;
      anyChange.delete(load);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return plans;
}

/** Every day in a range (a week, a month or a year), refreshed whenever any day is saved. */
export function useDays(dates: string[]) {
  const [days, setDays] = useState<{ key: string; days: Record<string, Day> } | null>(null);
  const key = dates.length ? `${dates[0]}..${dates.at(-1)}` : '';
  useEffect(() => {
    let live = true;
    const load = async () => {
      const missing = dates.filter((d) => !cache.has(d));
      try {
        for (const [k, raw] of await AsyncStorage.multiGet(missing.map(dayKey))) cache.set(k.slice(4), raw ? normalize(JSON.parse(raw)) : emptyDay());
      } catch {
        // Unreadable storage: show what is cached.
      }
      const out: Record<string, Day> = {};
      for (const d of dates) {
        const day = cache.get(d);
        if (day) out[d] = day;
      }
      if (live) setDays({ key, days: out });
    };
    void load();
    anyChange.add(load);
    return () => {
      live = false;
      anyChange.delete(load);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // Until the new range has loaded, report nothing rather than the previous range's days.
  return days?.key === key ? days.days : null;
}

/* ---------- reviews of a week, month or year ---------- */

const reflections = new Map<string, Reflection>();
const reflectionKey = (k: string) => `fb:${k}`;

export async function loadReflection(k: string): Promise<Reflection> {
  const hit = reflections.get(k);
  if (hit) return hit;
  let r = emptyReflection();
  try {
    const raw = await AsyncStorage.getItem(reflectionKey(k));
    if (raw) r = { ...r, ...JSON.parse(raw) };
  } catch {
    // Unreadable storage: start the review empty.
  }
  reflections.set(k, r);
  return r;
}

export async function saveReflection(k: string, fn: (r: Reflection) => Reflection) {
  const next = fn(await loadReflection(k));
  reflections.set(k, next);
  await AsyncStorage.setItem(reflectionKey(k), JSON.stringify(next));
  return next;
}

export function useReflection(k: string) {
  const [r, setR] = useState<{ k: string; r: Reflection } | null>(null);
  useEffect(() => {
    let live = true;
    loadReflection(k).then((v) => live && setR({ k, r: v }));
    return () => {
      live = false;
    };
  }, [k]);
  const save = useCallback(
    async (fn: (r: Reflection) => Reflection) => {
      const next = await saveReflection(k, fn);
      setR({ k, r: next });
    },
    [k],
  );
  return [r?.k === k ? r.r : null, save] as const;
}

/** After a restore or a sync: forget cached reviews so the next look reads the stored ones. */
export function reloadReflections() {
  reflections.clear();
}
