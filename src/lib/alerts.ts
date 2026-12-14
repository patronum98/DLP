/**
 * When the phone should ring: alerts before plans, to-do reminders and the daily nudges.
 * Pure functions (tested); src/lib/notify.ts hands the result to the phone.
 */
import type { Todo } from './todos';
import { addDays, fm, fromYmd, pad, WEEKDAY } from './time';
import type { Day } from './types';

export type Daily = { on: boolean; /** Minutes from midnight. */ min: number };
export type NotifySettings = {
  /** Minutes before a plan starts; null turns plan alerts off. A plan can choose its own (`Item.alarm`). */
  planLead: number | null;
  /** 오늘 일정 확인 */
  morning: Daily;
  /** 내일 계획 세우기 */
  evening: Daily;
  /** 오늘 돌아보기 */
  review: Daily;
};
export const DEFAULT_NOTIFY: NotifySettings = {
  planLead: 10,
  morning: { on: true, min: 8 * 60 },
  evening: { on: true, min: 21 * 60 },
  review: { on: false, min: 22 * 60 + 30 },
};

/** The daily nudges, in the order the settings screen lists them. */
export const DAILY: { key: 'morning' | 'evening' | 'review'; label: string; title: string; body: string; url: string }[] = [
  { key: 'morning', label: '아침: 오늘 일정 확인', title: '좋은 아침이에요', body: '오늘 일정을 확인해 보세요.', url: '/' },
  { key: 'evening', label: '저녁: 내일 계획 세우기', title: '내일 계획을 세워 볼까요?', body: '계획하기에서 내일 할 일을 시간표에 넣어 보세요.', url: '/plan' },
  { key: 'review', label: '밤: 오늘 돌아보기', title: '오늘 하루는 어땠나요?', body: '한 일을 기록하고 피드백을 남겨 보세요.', url: '/review' },
];

/** Choices for "how long before a plan": 0 is at the start. */
export const LEADS = [0, 5, 10, 30, 60, 1440];
export const leadLabel = (m: number) => (m === 0 ? '정시' : m < 60 ? `${m}분 전` : m % 1440 === 0 ? `${m / 1440}일 전` : m % 60 === 0 ? `${m / 60}시간 전` : `${m}분 전`);

export type Alert = { key: string; at: number; title: string; body: string; url: string };

/** A clock time in Korean, e.g. "오후 3:05". */
export const ampm = (min: number) => {
  const h = Math.floor(min / 60) % 24;
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(min % 60)}`;
};
const at = (date: string, min: number) => {
  const d = fromYmd(date);
  d.setMinutes(min);
  return d.getTime();
};

/** One alert per plan still ahead, `lead` minutes before it starts (or the plan's own choice; -1 is none). */
export function planAlerts(days: { date: string; day: Day }[], lead: number | null, now: number): Alert[] {
  const out: Alert[] = [];
  for (const { date, day } of days)
    for (const p of day.plan) {
      const L = p.alarm === undefined ? lead : p.alarm < 0 ? null : p.alarm;
      if (L == null) continue;
      const t = at(date, p.s - L);
      if (t <= now) continue;
      out.push({ key: `plan:${date}:${p.id}`, at: t, title: p.t, body: `${L === 0 ? '지금 시작해요' : `${leadLabel(L).replace(' 전', '')} 뒤 시작`} · ${fm(p.s)}–${fm(p.e)}`, url: '/' });
    }
  return out;
}

/** A to-do's reminder is stored as "YYYY-MM-DDTHH:MM", local time. */
export const toRemind = (date: string, min: number) => `${date}T${fm(min)}`;
export function fromRemind(r: string) {
  const [date, time] = r.split('T');
  const [h, m] = (time ?? '').split(':').map(Number);
  return { date, min: h * 60 + m };
}
/** "오늘 오후 9:00", "내일 오전 9:00", "12/18(금) 오전 9:00" */
export function remindLabel(r: string, today: string) {
  const { date, min } = fromRemind(r);
  const d = fromYmd(date);
  const day = date === today ? '오늘' : date === addDays(today, 1) ? '내일' : `${d.getMonth() + 1}/${d.getDate()}(${WEEKDAY[d.getDay()]})`;
  return `${day} ${ampm(min)}`;
}

export function todoAlerts(todos: Todo[], now: number): Alert[] {
  return todos
    .filter((t) => !t.done && t.remind)
    .map((t) => {
      const { date, min } = fromRemind(t.remind!);
      return { key: `todo:${t.id}`, at: at(date, min), title: '할 일 리마인드', body: t.text, url: '/plan?tab=todos' };
    })
    .filter((a) => Number.isFinite(a.at) && a.at > now);
}

/** The soonest alerts first, at most `max` of them (an iPhone keeps 64 waiting notifications). */
export const soonest = (alerts: Alert[], max: number) => [...alerts].sort((a, b) => a.at - b.at).slice(0, Math.max(0, max));
