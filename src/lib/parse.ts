import type { Kind } from './types';

/**
 * Turns one line typed (or spoken) in the prompt bar into a command.
 *
 *   3시 운동 @헬스장 버스          → add to plan, 15:00–16:00
 *   실제 2시-4시 공부 @도서관       → add to actual
 *   폰 10시 유튜브 40분            → add to phone
 *   3시 운동 삭제 / 계획 전부 삭제   → delete
 *   운동 완료 / 독서 못함           → check a plan
 *   운동 5시로 변경                → move
 *   내일 9시 병원                  → same, on another day
 *   메모 … / 일기 …               → append to notes
 */
export type Op = 'add' | 'del' | 'done' | 'miss' | 'move' | 'note';

export type Command = {
  kind: Kind | 'memo' | 'diary';
  op: Op;
  /** Day offset from the day being viewed. */
  off: number;
  /** True when the line began with 계획/실제/폰, so delete should not look in other columns. */
  explicitKind: boolean;
  s?: number;
  e?: number;
  t: string;
  place?: string;
  tr?: string;
  all?: boolean;
  text?: string;
};

type Period = 'am' | 'pm' | 'night' | undefined;

const PERIOD: Record<string, Period> = { 오전: 'am', 새벽: 'am', 아침: 'am', 오후: 'pm', 낮: 'pm', 저녁: 'pm', 밤: 'night' };

const TRANSPORT: [string, string][] = [
  ['지하철', '지하철'],
  ['전철', '지하철'],
  ['버스', '버스'],
  ['택시', '택시'],
  ['도보', '도보'],
  ['걸어서', '도보'],
  ['걸어', '도보'],
  ['자전거', '자전거'],
  ['따릉이', '자전거'],
  ['자가용', '자가용'],
  ['운전', '자가용'],
  ['차로', '자가용'],
  ['차 타고', '자가용'],
  ['KTX', 'KTX'],
  ['기차', '기차'],
  ['비행기', '비행기'],
  ['킥보드', '킥보드'],
];

// "3시", "3시 30분", "3시반", "15:30", optionally with a period word in front and 부터/까지/에/- after.
// (?!간) keeps "1시간" from being read as one o'clock.
const TIME = /(오전|오후|아침|낮|저녁|밤|새벽)?\s*(\d{1,2})(?:\s*시(?!간)\s*(?:(\d{1,2})\s*분|(반))?|:(\d{2}))\s*(에서부터|부터|까지|에|~|-|–)?/g;

/**
 * Hour without am/pm: 1–6 reads as afternoon ("3시 운동" = 15:00), 7–11 as morning,
 * unless the line talks about the evening.
 */
export function toMinutes(per: Period, h: number, mm: number) {
  let hour = h;
  if (per === 'pm' && hour < 12) hour += 12;
  else if (per === 'night') {
    if (hour < 5) hour += 24;
    else if (hour < 12) hour += 12;
  } else if (per === 'am' && hour === 12) hour = 0;
  else if (!per && hour >= 1 && hour <= 6) hour += 12;
  return hour * 60 + mm;
}

export function parse(raw: string): Command {
  let s = raw.trim();
  let m: RegExpMatchArray | null;
  const r: Command = { kind: 'plan', op: 'add', off: 0, explicitKind: false, t: '' };

  if ((m = s.match(/^(오늘|내일|모레|어제|그저께)\s*/))) {
    r.off = { 오늘: 0, 내일: 1, 모레: 2, 어제: -1, 그저께: -2 }[m[1] as '오늘'];
    s = s.slice(m[0].length);
  }
  if ((m = s.match(/^(메모|일기)\s*[:：]?\s*/))) {
    return { ...r, kind: m[1] === '메모' ? 'memo' : 'diary', op: 'note', text: s.slice(m[0].length) };
  }
  if ((m = s.match(/^(실제|기록|한\s*일)\s*[:：]?\s*/))) r.kind = 'act';
  else if ((m = s.match(/^(폰|핸드폰|휴대폰|스크린\s*타임|스크린)\s*[:：]?\s*/))) r.kind = 'phone';
  else m = s.match(/^계획\s*[:：]?\s*/);
  if (m) {
    r.explicitKind = true;
    s = s.slice(m[0].length);
  }

  if (/(삭제|지워|지우기|없애|빼\s*줘|취소)/.test(s)) {
    r.op = 'del';
    s = s.replace(/(을|를)?\s*(삭제|지워|지우기|없애|빼\s*줘|취소)\S*/g, ' ');
    if (/(전부|모두|싹|다\s*$)/.test(s)) {
      r.all = true;
      s = s.replace(/(전부|모두|싹|다\s*$)/g, ' ');
    }
  } else if (/(완료|했음|했어|했다|끝냄|체크|성공)\S*\s*$/.test(s)) {
    r.op = 'done';
    s = s.replace(/(을|를)?\s*(완료|했음|했어|했다|끝냄|체크|성공)\S*\s*$/, ' ');
  } else if (/(못\s*함|못\s*했|안\s*함|안\s*했|스킵|패스|실패)\S*\s*$/.test(s)) {
    r.op = 'miss';
    s = s.replace(/(은|는|을|를)?\s*(못\s*함|못\s*했|안\s*함|안\s*했|스킵|패스|실패)\S*\s*$/, ' ');
  } else if (/(변경|옮겨|옮기기|바꿔|미뤄|미루기|당겨)/.test(s)) {
    r.op = 'move';
    s = s.replace(/(으로|로)?\s*(변경|옮겨|옮기기|바꿔|미뤄|미루기|당겨)\S*/g, ' ');
  }

  const times: { per: Period; h: number; mm: number }[] = [];
  s = s.replace(TIME, (_all, per: string, h: string, mi: string, half: string, col: string) => {
    times.push({ per: PERIOD[per], h: +h, mm: mi ? +mi : half ? 30 : col ? +col : 0 });
    return ' ';
  });
  if (times.length) {
    const a = times[0];
    if (!a.per && a.h >= 7 && a.h <= 11 && /(저녁|밤|야식|술|회식)/.test(raw)) a.per = 'pm';
    r.s = toMinutes(a.per, a.h, a.mm);
    const b = times[1];
    if (b) {
      let e = toMinutes(b.per ?? a.per, b.h, b.mm);
      if (!b.per && !a.per && r.s >= 12 * 60 && b.h < 12) e = (b.h + 12) * 60 + b.mm;
      while (e <= r.s) e += 12 * 60;
      r.e = e;
    }
  }

  let d: number | undefined;
  if ((m = s.match(/(\d+(?:\.\d+)?)\s*시간\s*(반)?(?:\s*(\d+)\s*분)?(?:\s*동안)?/))) {
    d = Math.round(parseFloat(m[1]) * 60 + (m[2] ? 30 : 0) + (m[3] ? +m[3] : 0));
    s = s.replace(m[0], ' ');
  } else if ((m = s.match(/(\d+)\s*분(?:\s*동안)?/))) {
    d = +m[1];
    s = s.replace(m[0], ' ');
  }

  if ((m = s.match(/@\s*(\S+)/))) {
    r.place = m[1];
    s = s.replace(m[0], ' ');
  } else if ((m = s.match(/(\S+)에서/))) {
    r.place = m[1];
    s = s.replace(m[0], ' ');
  }

  for (const [word, name] of TRANSPORT) {
    const re = new RegExp(`${word}(으로|로|타고|이용)?(\\s*(가기|가서|이동))?`);
    if (re.test(s)) {
      r.tr = name;
      s = s.replace(re, ' ');
      break;
    }
  }

  r.t = s
    .replace(/\s+/g, ' ')
    .replace(/^(에|은|는)\s+/, '')
    .replace(/\s*(을|를|은|는)$/, '')
    .trim();
  if (r.s != null && r.e == null) r.e = r.s + (d ?? (r.kind === 'phone' ? 30 : 60));
  return r;
}
