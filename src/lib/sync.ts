import { Platform } from 'react-native';

import UsageStats from '../../modules/usage-stats';
import { visitsFor } from './location';
import { overlap, sim } from './match';
import { updateDay } from './store';
import { fromYmd } from './time';
import type { Day, Item } from './types';

/**
 * Rebuilds the automatic part of a day from what the phone recorded:
 * place visits and trips go into the actual column, app sessions into the phone column.
 * Typed entries are never touched; edits and deletions of auto entries are kept.
 */
export async function syncDay(date: string): Promise<{ places: number; apps: number; note?: string }> {
  const [loc, phone] = await Promise.all([locationItems(date), phoneItems(date)]);
  let places = 0;
  let apps = 0;
  await updateDay(date, (d) => {
    const manualAct = d.act.filter((x) => !x.auto);
    const act = loc.items
      .filter((x) => !d.dismissed.includes(x.id))
      .map((x) => ({ ...x, ...d.overrides[x.id] }))
      .map((v) => (v.move ? v : nameFromPlan(v, d)))
      // A typed entry covering most of a visit already describes it: fill in its place instead of duplicating.
      .filter((v) => {
        if (v.move) return true;
        const typed = manualAct.find((m) => overlap(m, v) >= 0.5 * Math.min(m.e - m.s, v.e - v.s));
        if (typed && !typed.place) typed.place = v.place;
        return !typed;
      });
    places = act.filter((x) => !x.move).length;
    d.act = [...manualAct, ...act];
    if (phone.items) {
      const kept = phone.items.filter((x) => !d.dismissed.includes(x.id)).map((x) => ({ ...x, ...d.overrides[x.id] }));
      apps = kept.length;
      d.phone = [...d.phone.filter((x) => !x.auto), ...kept];
    }
    return d;
  });
  return { places, apps, note: phone.note };
}

/** A visit that overlaps a plan at the same place takes the plan's title ("헬스장" → "운동"). */
function nameFromPlan(v: Item, d: Day): Item {
  if (d.overrides[v.id]?.t) return v;
  const p = d.plan.find((x) => overlap(x, v) > 0 && x.place && sim(x.place, v.place));
  return p ? { ...v, t: p.t } : v;
}

async function locationItems(date: string): Promise<{ items: Item[] }> {
  try {
    const { visits, trips, dayStart } = await visitsFor(date);
    const min = (ms: number) => Math.round((ms - dayStart) / 60000);
    const items: Item[] = [];
    visits.forEach((v, i) => {
      items.push({ id: `v-${v.s}`, s: min(v.s), e: min(v.e), t: v.name, place: v.name, tr: i > 0 ? (trips.find((t) => t.e === v.s)?.mode ?? '') : '', auto: true });
    });
    for (const t of trips) {
      items.push({ id: `m-${t.s}`, s: min(t.s), e: min(t.e), t: `${t.mode} 이동 ${t.km.toFixed(1)}km`, place: '', tr: t.mode, auto: true, move: true });
    }
    return { items: items.filter((x) => x.e > x.s) };
  } catch {
    return { items: [] };
  }
}

const MERGE_GAP = 2 * 60 * 1000;
const MIN_SESSION = 60 * 1000;

async function phoneItems(date: string): Promise<{ items: Item[] | null; note?: string }> {
  if (Platform.OS !== 'android' || !UsageStats) return { items: null };
  // Basic mode: without the permission there is simply no phone column; 설정 explains how to turn it on.
  if (!UsageStats.hasPermission()) return { items: null };
  const start = fromYmd(date).getTime();
  const sessions = await UsageStats.getSessions(start, start + 24 * 3600 * 1000);
  // Join quick back-and-forth in the same app into one stretch, then drop glances under a minute.
  const merged: { app: string; s: number; e: number }[] = [];
  for (const x of [...sessions].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && last.app === x.appName && x.start - last.e <= MERGE_GAP) last.e = Math.max(last.e, x.end);
    else merged.push({ app: x.appName, s: x.start, e: x.end });
  }
  const min = (ms: number) => Math.round((ms - start) / 60000);
  const items = merged.filter((x) => x.e - x.s >= MIN_SESSION).map((x) => ({ id: `p-${x.s}`, s: min(x.s), e: Math.max(min(x.e), min(x.s) + 1), t: x.app, place: '', tr: '', auto: true }));
  return { items };
}
