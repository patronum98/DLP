import { key as titleKey } from './match';
import { stats } from './stats';
import { addDays, dur, fromYmd, pad, WEEKDAY, ymd } from './time';
import type { Day } from './types';

/**
 * Feedback beyond one day: a week (Sunday to Saturday, like the calendars), a month or a year.
 * Everything here is pure, so it can be tested; loading and saving live in store.ts.
 */
export type Period = 'week' | 'month' | 'year';

export const PERIOD_NAME: Record<Period, string> = { week: '주간', month: '월간', year: '연간' };
export const NEXT_NAME: Record<Period, string> = { week: '다음 주', month: '다음 달', year: '내년' };

export type Range = { kind: Period; key: string; label: string; start: string; end: string; dates: string[] };

export function periodRange(kind: Period, anchor: string): Range {
  const a = fromYmd(anchor);
  let start: string;
  let end: string;
  let label: string;
  let key: string;
  if (kind === 'week') {
    start = addDays(anchor, -a.getDay());
    end = addDays(start, 6);
    const s = fromYmd(start);
    const e = fromYmd(end);
    label = `${s.getMonth() + 1}월 ${s.getDate()}일 – ${e.getMonth() === s.getMonth() ? '' : `${e.getMonth() + 1}월 `}${e.getDate()}일`;
    if (s.getFullYear() !== e.getFullYear()) label = `${s.getFullYear()}년 ${label}`;
    key = `week:${start}`;
  } else if (kind === 'month') {
    start = `${a.getFullYear()}-${pad(a.getMonth() + 1)}-01`;
    end = ymd(new Date(a.getFullYear(), a.getMonth() + 1, 0));
    label = `${a.getFullYear()}년 ${a.getMonth() + 1}월`;
    key = `month:${start.slice(0, 7)}`;
  } else {
    start = `${a.getFullYear()}-01-01`;
    end = `${a.getFullYear()}-12-31`;
    label = `${a.getFullYear()}년`;
    key = `year:${a.getFullYear()}`;
  }
  const dates: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);
  return { kind, key, label, start, end, dates };
}

/** The same kind of period n steps away, as a date inside it. */
export function shiftPeriod(kind: Period, anchor: string, n: number) {
  if (kind === 'week') return addDays(anchor, 7 * n);
  const a = fromYmd(anchor);
  return kind === 'month' ? ymd(new Date(a.getFullYear(), a.getMonth() + n, 1)) : `${a.getFullYear() + n}-01-01`;
}

export type Bar = { key: string; label: string; long: string; score: number | null; rate: number | null; date?: string };
export type Ranked = { t: string; n: number; done: number };

export const hasRecord = (d: Day | undefined) => !!d && (d.plan.length > 0 || d.act.length > 0 || d.phone.length > 0);

export function aggregate(range: Range, days: Record<string, Day>, todayStr: string) {
  const past = range.dates.filter((d) => d <= todayStr);
  const recorded = past.filter((d) => hasRecord(days[d]));
  const per = recorded.map((date) => ({ date, S: stats(days[date], date), day: days[date] }));

  let judged = 0,
    done = 0,
    part = 0,
    miss = 0,
    plans = 0,
    planMin = 0,
    actMin = 0,
    unplannedMin = 0,
    phoneMin = 0,
    moveMin = 0,
    moves = 0;
  const planCount = new Map<string, Ranked>();
  const extra = new Map<string, Ranked>();
  const apps = new Map<string, number>();
  for (const { S } of per) {
    judged += S.judged.length;
    done += S.done;
    part += S.part;
    miss += S.judged.filter((p) => p.st === 'miss').length;
    plans += S.plans.length;
    planMin += S.planMin;
    actMin += S.actMin;
    unplannedMin += S.unplannedMin;
    phoneMin += S.phoneMin;
    moveMin += S.moveMin;
    moves += S.moves.length;
    for (const p of S.plans) {
      const k = titleKey(p.t);
      const r = planCount.get(k) ?? { t: p.t, n: 0, done: 0 };
      r.n++;
      if (p.st === 'done') r.done++;
      planCount.set(k, r);
    }
    for (const a of S.unplanned) {
      const k = titleKey(a.t);
      const r = extra.get(k) ?? { t: a.t, n: 0, done: 0 };
      r.n += a.e - a.s;
      extra.set(k, r);
    }
    for (const [app, m] of S.apps) apps.set(app, (apps.get(app) ?? 0) + m);
  }
  const rate = judged ? (done + 0.5 * part) / judged : null;
  const scored = per.filter((x) => x.S.score != null);
  const avgScore = scored.length ? Math.round(scored.reduce((s, x) => s + x.S.score!, 0) / scored.length) : null;
  const byScore = [...scored].sort((x, y) => y.S.score! - x.S.score!);
  const best = byScore.length >= 2 ? byScore[0] : undefined;
  const worst = byScore.length >= 2 && byScore.at(-1)!.S.score! < byScore[0].S.score! ? byScore.at(-1) : undefined;

  // One bar per day (week, month) or per month (year).
  const byDate = new Map(per.map((x) => [x.date, x]));
  let bars: Bar[];
  if (range.kind === 'year') {
    const y = range.start.slice(0, 4);
    bars = Array.from({ length: 12 }, (_, i) => {
      const m = `${y}-${pad(i + 1)}`;
      const inMonth = per.filter((x) => x.date.startsWith(m));
      const sc = inMonth.filter((x) => x.S.score != null);
      const j = inMonth.reduce((s, x) => s + x.S.judged.length, 0);
      const r = inMonth.reduce((s, x) => s + x.S.done + 0.5 * x.S.part, 0);
      return {
        key: m,
        label: `${i + 1}`,
        long: `${i + 1}월 · 기록한 날 ${inMonth.length}일`,
        score: sc.length ? Math.round(sc.reduce((s, x) => s + x.S.score!, 0) / sc.length) : null,
        rate: j ? r / j : null,
      };
    });
  } else {
    bars = range.dates.map((date) => {
      const d = fromYmd(date);
      const x = byDate.get(date);
      return {
        key: date,
        date,
        label: range.kind === 'week' ? WEEKDAY[d.getDay()] : `${d.getDate()}`,
        long: `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAY[d.getDay()]}요일`,
        score: x?.S.score ?? null,
        rate: x?.S.rate ?? null,
      };
    });
  }

  const top = (m: Map<string, Ranked>, n: number) => [...m.values()].sort((a, b) => b.n - a.n).slice(0, n);
  return {
    range,
    elapsed: past.length,
    recordedDays: recorded.length,
    diaryDays: per.filter((x) => x.day.diary.trim()).length,
    plans,
    judged,
    done,
    part,
    miss,
    rate,
    planMin,
    actMin,
    unplannedMin,
    phoneMin,
    moveMin,
    moves,
    avgScore,
    best: best && { date: best.date, score: best.S.score! },
    worst: worst && { date: worst.date, score: worst.S.score! },
    bars,
    topPlans: top(planCount, 5),
    topUnplanned: top(extra, 3),
    topApps: [...apps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
    per,
  };
}

export type Aggregate = ReturnType<typeof aggregate>;

export type Reflection = { keep: string; problem: string; try: string; aiEval?: string };
export const emptyReflection = (): Reflection => ({ keep: '', problem: '', try: '' });

const pct = (v: number | null) => (v == null ? '-' : `${Math.round(v * 100)}%`);

/** Plain-language findings for the period, shown under the numbers. */
export function periodNotes(A: Aggregate): string[] {
  const out: string[] = [];
  const unit = A.range.kind === 'year' ? '올해' : A.range.kind === 'month' ? '이번 달' : '이번 주';
  if (!A.recordedDays) return [`${unit}에는 아직 기록이 없어요. 계획하기에서 계획을 넣으면 여기에 모여요.`];
  out.push(`${A.elapsed}일 중 ${A.recordedDays}일 기록했어요.`);
  if (A.judged)
    out.push(`지나간 계획 ${A.judged}개 중 ${A.done}개를 지켰고${A.part ? `, ${A.part}개는 일부만` : ''}${A.miss ? `, ${A.miss}개는 놓쳤어요.` : '어요.'}`.replace('지켰고어요', '지켰어요'));
  const often = A.topPlans.filter((p) => p.n >= 2);
  const weak = often.filter((p) => p.done / p.n < 0.5).sort((a, b) => a.done / a.n - b.done / b.n)[0];
  const strong = often.filter((p) => p.done / p.n >= 0.7)[0];
  if (strong) out.push(`'${strong.t}'은 ${strong.n}번 중 ${strong.done}번 지켰어요. 자리 잡은 습관이에요.`);
  if (weak) out.push(`'${weak.t}'은 ${weak.n}번 계획했지만 ${weak.done}번만 지켰어요. 시간이나 양을 바꿔 볼 만해요.`);
  if (A.topUnplanned[0]) out.push(`계획 밖 활동 ${dur(A.unplannedMin)}, 가장 많은 건 ${A.topUnplanned.map((x) => `${x.t}(${dur(x.n)})`).join(', ')}.`);
  if (A.phoneMin && A.recordedDays) out.push(`폰은 기록한 날 하루 평균 ${dur(A.phoneMin / A.recordedDays)}${A.topApps[0] ? `, ${A.topApps[0][0]}이 가장 많았어요` : ''}.`);
  if (A.moves) out.push(`이동 ${A.moves}번, ${dur(A.moveMin)}.`);
  return out;
}

/** The period as text for Claude: totals, then each day (or month), then the person's own review. */
export function periodBrief(A: Aggregate, r: Reflection) {
  const lines = [
    `기간: ${A.range.label} (${PERIOD_NAME[A.range.kind]}, ${A.range.start} ~ ${A.range.end})`,
    `[합계] 지난 ${A.elapsed}일 중 기록한 날 ${A.recordedDays}일, 계획 ${A.plans}개, 판정된 계획 ${A.judged}개 중 지킴 ${A.done} / 일부 ${A.part} / 놓침 ${A.miss}, 이행률 ${pct(A.rate)}, 평균 점수 ${A.avgScore ?? '-'}`,
    `[시간] 계획 ${dur(A.planMin)}, 실제 기록 ${dur(A.actMin)}, 계획 밖 활동 ${dur(A.unplannedMin)}, 폰 ${dur(A.phoneMin)}, 이동 ${A.moves}번 ${dur(A.moveMin)}`,
    `[자주 한 계획] ${A.topPlans.map((p) => `${p.t} ${p.n}번 중 ${p.done}번 지킴`).join(', ') || '(없음)'}`,
    `[계획 밖 활동] ${A.topUnplanned.map((x) => `${x.t} ${dur(x.n)}`).join(', ') || '(없음)'}`,
    `[많이 쓴 앱] ${A.topApps.map(([a, m]) => `${a} ${dur(m)}`).join(', ') || '(없음)'}`,
  ];
  if (A.range.kind === 'year') {
    lines.push(`[월별]\n${A.bars.map((b) => `${b.long}: 평균 점수 ${b.score ?? '-'}, 이행률 ${pct(b.rate)}`).join('\n')}`);
  } else {
    const days = A.per.map(({ date, S, day }) => {
      const d = fromYmd(date);
      const diary = day.diary.trim().replace(/\s+/g, ' ');
      return `${d.getMonth() + 1}/${d.getDate()}(${WEEKDAY[d.getDay()]}) 점수 ${S.score ?? '-'}, 계획 ${S.plans.map((p) => `${p.t}:${{ done: '지킴', part: '일부', miss: '놓침', wait: '아직' }[p.st]}`).join(' ') || '없음'}, 계획 밖 ${dur(S.unplannedMin)}, 폰 ${dur(S.phoneMin)}${diary ? `, 일기: ${diary.slice(0, 120)}` : ''}`;
    });
    lines.push(`[날짜별]\n${days.join('\n') || '(없음)'}`);
  }
  lines.push(`[스스로 쓴 회고]\n잘한 점: ${r.keep.trim() || '(없음)'}\n아쉬운 점: ${r.problem.trim() || '(없음)'}\n${NEXT_NAME[A.range.kind]} 할 것: ${r.try.trim() || '(없음)'}`);
  return lines.join('\n\n');
}
