import { aiReady, parseWithClaude } from './ai';
import { overlap, sim } from './match';
import { parse, type Command } from './parse';
import { pastPlans } from './past';
import { loadDay, saveDay, scheduledDays, updateDay } from './store';
import { addDays, fm, uid } from './time';
import { NAME, type Day, type Item, type Kind } from './types';

export type Result = { ok: boolean; msg: string; date: string; undo?: Day };

function find(list: Item[], r: Command) {
  return list.filter((x) => (r.s == null || r.op === 'move' || x.s === r.s || overlap(x, { s: r.s, e: r.s + 1 }) > 0) && (!r.t || sim(x.t, r.t)));
}

/** Remove items; auto items are remembered as dismissed so a re-sync does not restore them. */
function remove(d: Day, kind: Kind, ids: Set<string>) {
  for (const x of d[kind]) if (ids.has(x.id) && x.auto) d.dismissed.push(x.id);
  d[kind] = d[kind].filter((x) => !ids.has(x.id));
  for (const id of ids) delete d.checks[id];
}

/** Runs one prompt-bar line against the day being viewed. */
export async function run(text: string, viewing: string, only?: 'plan'): Promise<Result> {
  let r = parse(text);
  // 계획하기 writes plans only: no 실제, phone or notes, and no ticking plans off (that records 실제).
  if (only && (r.kind !== 'plan' || r.op === 'note' || r.op === 'done' || r.op === 'miss'))
    return { ok: false, msg: '계획하기에서는 계획만 적을 수 있어요. 예: 3시 운동 · 운동 5시로 변경 · 3시 운동 삭제', date: viewing };
  const date = r.off ? addDays(viewing, r.off) : viewing;
  const before = structuredClone(await loadDay(date));
  const fail = (msg: string): Result => ({ ok: false, msg, date });
  const done = async (d: Day, msg: string): Promise<Result> => {
    await saveDay(date, d);
    return { ok: true, msg, date, undo: before };
  };
  const d = structuredClone(before);

  if (r.op === 'note') {
    if (!r.text) return fail('내용을 같이 적어 주세요. 예: 메모 우유 사기');
    const k = r.kind as 'memo' | 'diary';
    d[k] = d[k] ? `${d[k]}\n${r.text}` : r.text;
    return done(d, `${k === 'memo' ? '메모' : '일기'}에 적었어요.`);
  }

  const kind = r.kind as Kind;
  if (r.op === 'add') {
    if (r.s == null) {
      const ai = aiReady ? await parseWithClaude(text).catch(() => null) : null;
      if (!ai) return fail('시간을 못 찾았어요. 예: 3시 운동 · 오후 2시-4시 공부 @도서관');
      r = only ? { ...ai, kind: 'plan' } : ai;
    }
    if (!r.t) return fail('무엇을 하는지 같이 적어 주세요. 예: 3시 운동');
    const k = r.kind as Kind;
    d[k].push({ id: uid(), s: r.s!, e: r.e!, t: r.t, place: r.place ?? '', tr: r.tr ?? '' });
    return done(d, `${NAME[k]}에 추가: ${fm(r.s!)}–${fm(r.e!)} ${r.t}${r.place ? ` @${r.place}` : ''}${r.tr ? ` · ${r.tr}` : ''}`);
  }

  if (r.op === 'del') {
    if (r.all) {
      if (!d[kind].length) return fail(`${NAME[kind]}이 이미 비어 있어요.`);
      remove(d, kind, new Set(d[kind].map((x) => x.id)));
      return done(d, `${NAME[kind]}을 모두 지웠어요.`);
    }
    if (r.s == null && !r.t) return fail('무엇을 지울지 알려 주세요. 예: 3시 운동 삭제 · 폰 유튜브 삭제');
    let k = kind;
    let hit = find(d[k], r);
    if (!hit.length && !r.explicitKind) {
      for (const other of ['act', 'phone'] as Kind[]) {
        const h = find(d[other], r);
        if (h.length) {
          k = other;
          hit = h;
          break;
        }
      }
    }
    if (!hit.length) return fail('맞는 일정을 못 찾았어요.');
    remove(d, k, new Set(hit.map((x) => x.id)));
    return done(d, `${NAME[k]}에서 삭제: ${hit.map((x) => `${fm(x.s)} ${x.t}`).join(', ')}`);
  }

  if (r.op === 'done' || r.op === 'miss') {
    const hit = find(d.plan, r);
    if (!hit.length) return fail('그 계획을 못 찾았어요.');
    const p = hit[0];
    d.checks[p.id] = r.op;
    if (r.op === 'done' && !d.act.some((a) => sim(a.t, p.t) && overlap(a, p) > 0)) {
      d.act.push({ id: uid(), s: p.s, e: p.e, t: p.t, place: p.place, tr: p.tr });
    }
    return done(d, `${fm(p.s)} ${p.t}: ${r.op === 'done' ? '완료로 체크하고 실제 기록에도 넣었어요' : '못 함으로 체크했어요'}`);
  }

  // move
  if (r.s == null) return fail('어느 시간으로 옮길지 알려 주세요. 예: 운동 5시로 변경');
  const x = d[kind].find((it) => r.t && sim(it.t, r.t));
  if (!x) return fail('옮길 일정을 못 찾았어요.');
  const len = x.e - x.s;
  x.s = r.s;
  x.e = r.e && r.e - r.s !== 60 ? r.e : r.s + len;
  return done(d, `${x.t}을 ${fm(x.s)}–${fm(x.e)}로 옮겼어요.`);
}

/** Saves an edit from the item sheet. Edits to auto items are kept as overrides so syncs respect them. */
export function editItem(date: string, kind: Kind, id: string, patch: Partial<Item>) {
  return updateDay(date, (d) => {
    const x = d[kind].find((it) => it.id === id);
    if (!x) return;
    Object.assign(x, patch);
    if (x.auto) d.overrides[id] = { ...d.overrides[id], ...patch };
  });
}

/** Adds an item made in the item sheet (tapping an empty spot on the timeline). */
export function addItem(date: string, kind: Kind, item: Omit<Item, 'id'>) {
  return updateDay(date, (d) => void d[kind].push({ ...item, id: uid() }));
}

export function deleteItem(date: string, kind: Kind, id: string) {
  return deleteItems(date, kind, [id]);
}

export function deleteItems(date: string, kind: Kind, ids: string[]) {
  return updateDay(date, (d) => remove(d, kind, new Set(ids)));
}

/**
 * Deletes past plans from the given days, or from every day up to today with 'all'.
 * Returns how many went and each changed day as it was, for undo.
 */
export async function clearPastPlans(dates: string[] | 'all', today: string, now: number) {
  const list = dates === 'all' ? [...(await scheduledDays())].filter((d) => d <= today) : dates;
  const undo: { date: string; day: Day }[] = [];
  let count = 0;
  for (const date of list) {
    const before = await loadDay(date);
    const gone = pastPlans(before.plan, date, today, now);
    if (!gone.length) continue;
    const d = structuredClone(before);
    remove(d, 'plan', new Set(gone.map((x) => x.id)));
    undo.push({ date, day: structuredClone(before) });
    await saveDay(date, d);
    count += gone.length;
  }
  return { count, undo };
}

/** How many past plans clearPastPlans('all') would delete. */
export async function countPastPlans(today: string, now: number) {
  let n = 0;
  for (const date of await scheduledDays()) if (date <= today) n += pastPlans((await loadDay(date)).plan, date, today, now).length;
  return n;
}
