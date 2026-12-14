/**
 * Turning the phone's calendar events (Google, Samsung … whatever the phone's calendar shows) into
 * plans, and merging them into a day. Pure (tested); src/lib/calendar.ts reads the phone's calendar.
 */
import { ymd } from './time';
import type { Day, Item } from './types';

export type CalEvent = { id: string; calendarId: string; title: string; location?: string | null; startDate: string | Date; endDate: string | Date; allDay: boolean; status?: string };
export type CalInfo = { title: string; color?: string };

/** Imported plans have ids starting with this; the rest of a day's plans are the person's own. */
export const CAL_PREFIX = 'c-';

/** Plans by date. All-day and cancelled events are left out: the timetable shows timed plans. */
export function eventsToItems(events: CalEvent[], cals: Record<string, CalInfo>): Map<string, Item[]> {
  const out = new Map<string, Item[]>();
  for (const ev of events) {
    if (ev.allDay || ev.status === 'canceled' || ev.status === 'cancelled') continue;
    const start = new Date(ev.startDate);
    const end = new Date(ev.endDate);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) continue;
    const date = ymd(start);
    const s = start.getHours() * 60 + start.getMinutes();
    const len = Math.min(1440, Math.round((end.getTime() - start.getTime()) / 60000));
    const cal = cals[ev.calendarId];
    const item: Item = {
      id: `${CAL_PREFIX}${ev.id}-${start.getTime()}`,
      s,
      e: s + Math.max(5, len),
      t: ev.title?.trim() || '(제목 없음)',
      place: ev.location?.trim() ?? '',
      tr: '',
      auto: true,
      // The calendar app alerts these already; a plan can still choose its own alert here.
      alarm: -1,
      cal: cal?.title ?? '캘린더',
      ...(cal?.color && /^#[0-9a-f]{6}$/i.test(cal.color) ? { color: cal.color } : {}),
    };
    out.set(date, [...(out.get(date) ?? []), item]);
  }
  return out;
}

/**
 * The day with its imported plans replaced by `items`. Plans deleted in this app stay deleted,
 * edits made here are kept, and the person's own plans are untouched. Null when nothing changes.
 */
export function mergeCalendar(d: Day, items: Item[]): Day | null {
  const fresh = items.filter((x) => !d.dismissed.includes(x.id)).map((x) => ({ ...x, ...d.overrides[x.id] }));
  const old = d.plan.filter((x) => x.id.startsWith(CAL_PREFIX));
  if (JSON.stringify(old) === JSON.stringify(fresh)) return null;
  return { ...d, plan: [...d.plan.filter((x) => !x.id.startsWith(CAL_PREFIX)), ...fresh] };
}
