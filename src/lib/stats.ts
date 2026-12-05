import { minutes, overlap, sim } from './match';
import { nowMin } from './time';
import type { Check, Day, Item } from './types';

export type PlanStatus = Item & { st: Check | 'wait'; why: string };

export function planStatus(day: Day, date: string, p: Item): PlanStatus {
  const manual = day.checks[p.id];
  const acts = day.act.filter((a) => !a.move && sim(a.t, p.t));
  const o = acts.reduce((s, a) => s + overlap(p, a), 0);
  const len = Math.max(1, p.e - p.s);
  let st: PlanStatus['st'] = o >= 0.7 * len ? 'done' : acts.length ? 'part' : p.e <= nowMin(date) ? 'miss' : 'wait';
  let why = st === 'part' ? (o ? '일부만 함' : '시간이 달랐음') : '';
  if (manual) {
    st = manual;
    why = '직접 체크';
  }
  return { ...p, st, why };
}

export type Stats = ReturnType<typeof stats>;

export function stats(day: Day, date: string) {
  const plans = day.plan.map((p) => planStatus(day, date, p));
  const judged = plans.filter((p) => p.st !== 'wait');
  const done = judged.filter((p) => p.st === 'done').length;
  const part = judged.filter((p) => p.st === 'part').length;
  const rate = judged.length ? (done + 0.5 * part) / judged.length : null;

  const doing = day.act.filter((a) => !a.move);
  const moves = day.act.filter((a) => a.move);
  const actMin = minutes(doing);
  const planMin = minutes(day.plan);
  const unplanned = doing.filter((a) => !day.plan.some((p) => sim(p.t, a.t)));
  const unplannedMin = minutes(unplanned);

  const phoneMin = minutes(day.phone);
  const byApp: Record<string, number> = {};
  for (const f of day.phone) byApp[f.t] = (byApp[f.t] ?? 0) + f.e - f.s;
  const apps = Object.entries(byApp).sort((a, b) => b[1] - a[1]);
  const phoneInPlan = day.phone.reduce((s, f) => s + day.plan.reduce((t, p) => t + overlap(f, p), 0), 0);
  const lateNight = day.phone.reduce((s, f) => s + overlap(f, { s: 23 * 60, e: 30 * 60 }), 0);
  const moveMin = minutes(moves);

  const cover = planMin ? Math.min(1, actMin / planMin) : actMin ? 1 : 0;
  const score =
    rate == null && !actMin ? null : Math.round(55 * (rate ?? 0.5) + 20 * cover + 25 * (1 - Math.min(1, phoneMin / 300)));

  return { plans, judged, done, part, rate, actMin, planMin, unplanned, unplannedMin, phoneMin, apps, phoneInPlan, lateNight, moves, moveMin, cover, score };
}

/** Plain-language findings shown under the meters. */
export function notes(day: Day, S: Stats): string[] {
  const fm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const d = (m: number) => (m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`);
  const out: string[] = [];
  if (!day.plan.length && !day.act.length && !day.phone.length) {
    out.push('아직 기록이 없어요. 아래 입력창에 "3시 운동"처럼 계획을 넣어 보세요. 위치와 폰 사용은 설정에서 켜면 자동으로 쌓여요.');
    return out;
  }
  if (S.judged.length) out.push(`지나간 계획 ${S.judged.length}개 중 ${S.done}개를 지켰고 ${S.part}개는 일부만 했어요.`);
  for (const p of S.plans.filter((x) => x.st === 'miss').slice(0, 2)) {
    const inst = day.act.filter((a) => !a.move && overlap(a, p) > 0).map((a) => a.t);
    const ph = [...new Set(day.phone.filter((f) => overlap(f, p) > 0).map((f) => f.t))];
    out.push(`${fm(p.s)} ${p.t}: 놓침${inst.length ? ` → 그 시간엔 ${inst.join(', ')}` : ph.length ? ` → 그 시간엔 폰(${ph.join(', ')})` : ''}`);
  }
  for (const p of S.plans.filter((x) => x.st === 'part' && x.why === '시간이 달랐음').slice(0, 1)) {
    const a = day.act.find((x) => sim(x.t, p.t));
    if (a) out.push(`${p.t}은 계획 ${fm(p.s)} → 실제 ${fm(a.s)}, ${a.s > p.s ? `${d(a.s - p.s)} 늦게` : `${d(p.s - a.s)} 일찍`} 시작했어요.`);
  }
  if (S.unplanned.length) out.push(`계획에 없던 일 ${d(S.unplannedMin)}: ${[...new Set(S.unplanned.map((a) => a.t))].slice(0, 3).join(', ')}`);
  if (S.apps[0]) out.push(`폰은 ${S.apps[0][0]}에 가장 많이(${d(S.apps[0][1])}) 썼어요${S.phoneInPlan ? `. 계획한 시간 중 ${d(S.phoneInPlan)}이 폰과 겹쳐요.` : '.'}`);
  if (S.lateNight >= 30) out.push(`밤 11시 이후 폰 ${d(S.lateNight)}. 잠들기 전 사용을 줄이면 내일 아침이 편해져요.`);
  if (S.moves.length) out.push(`이동 ${S.moves.length}번, ${d(S.moveMin)}.`);
  return out;
}
