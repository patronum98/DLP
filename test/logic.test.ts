import assert from 'node:assert/strict';
import { test } from 'node:test';

import { segment, type Point } from '../src/lib/geo';
import { parse } from '../src/lib/parse';
import { stats } from '../src/lib/stats';
import { fm } from '../src/lib/time';
import { emptyDay } from '../src/lib/types';

const p = (s: string) => {
  const r = parse(s);
  return { kind: r.kind, op: r.op, s: r.s != null ? fm(r.s) : undefined, e: r.e != null ? fm(r.e) : undefined, t: r.t, place: r.place, tr: r.tr };
};

test('adds with natural Korean times', () => {
  assert.deepEqual(p('3시 운동 @헬스장 버스'), { kind: 'plan', op: 'add', s: '15:00', e: '16:00', t: '운동', place: '헬스장', tr: '버스' });
  assert.deepEqual(p('오전 10시-12시 회의 @회사'), { kind: 'plan', op: 'add', s: '10:00', e: '12:00', t: '회의', place: '회사', tr: undefined });
  assert.equal(p('실제 2시-4시 공부 @도서관').kind, 'act');
  assert.deepEqual(p('폰 10시 유튜브 40분'), { kind: 'phone', op: 'add', s: '10:00', e: '10:40', t: '유튜브', place: undefined, tr: undefined });
  assert.deepEqual([p('밤 11시 반 독서 1시간').s, p('밤 11시 반 독서 1시간').e], ['23:30', '00:30']);
  assert.equal(p('강남역에서 7시 저녁 약속 택시').s, '19:00');
  assert.equal(p('강남역에서 7시 저녁 약속 택시').place, '강남역');
  assert.equal(p('15:30 미팅').s, '15:30');
});

test('reads delete, check, move and notes', () => {
  assert.equal(p('3시 운동 삭제').op, 'del');
  assert.equal(p('3시 운동 삭제').t, '운동');
  assert.equal(parse('계획 전부 삭제').all, true);
  assert.equal(p('운동 완료').op, 'done');
  assert.equal(p('독서 못함').op, 'miss');
  assert.deepEqual([p('운동 5시로 변경').op, p('운동 5시로 변경').s], ['move', '17:00']);
  assert.equal(parse('내일 9시 병원').off, 1);
  assert.deepEqual([parse('메모 우유 사기').kind, parse('메모 우유 사기').text], ['memo', '우유 사기']);
});

test('scores plan against actual', () => {
  const d = emptyDay();
  d.plan = [
    { id: 'a', s: 900, e: 960, t: '운동', place: '', tr: '' },
    { id: 'b', s: 1260, e: 1320, t: '독서', place: '', tr: '' },
  ];
  d.act = [{ id: 'x', s: 905, e: 960, t: '운동', place: '', tr: '' }];
  d.phone = [{ id: 'y', s: 1270, e: 1300, t: '유튜브', place: '', tr: '' }];
  const S = stats(d, '2000-01-01');
  assert.deepEqual(S.plans.map((x) => x.st), ['done', 'miss']);
  assert.equal(S.rate, 0.5);
  assert.equal(S.phoneInPlan, 30);
});

test('turns location points into visits and a trip', () => {
  const t0 = Date.UTC(2026, 0, 1, 0, 0);
  const min = (m: number) => t0 + m * 60000;
  const pts: Point[] = [];
  // Home for an hour, every 5 minutes.
  for (let m = 0; m <= 60; m += 5) pts.push([min(m), 37.5, 127.0, 10, 0]);
  // Bus ~6 km in 20 minutes: slow on average, but the device reports bursts of ~40 km/h.
  for (let k = 1; k <= 9; k++) pts.push([min(60 + k * 2), 37.5 + k * 0.005, 127.0 + k * 0.002, 10, k % 2 ? 11 : 2]);
  // Office for two hours.
  for (let m = 82; m <= 200; m += 5) pts.push([min(m), 37.55, 127.02, 10, 0]);
  const { visits, trips } = segment(pts, min(1440));
  assert.equal(visits.length, 2);
  assert.equal(trips.length, 1);
  assert.ok(trips[0].km > 4 && trips[0].km < 8, `km ${trips[0].km}`);
  assert.equal(trips[0].mode, '차·버스');
});

test('a steady 16 km/h with no fast bursts reads as cycling', () => {
  const t0 = Date.UTC(2026, 0, 1, 0, 0);
  const min = (m: number) => t0 + m * 60000;
  const pts: Point[] = [];
  for (let m = 0; m <= 30; m += 5) pts.push([min(m), 37.5, 127.0, 10, 0]);
  for (let k = 1; k <= 9; k++) pts.push([min(30 + k * 2), 37.5 + k * 0.005, 127.0 + k * 0.002, 10, 4.5]);
  for (let m = 52; m <= 120; m += 5) pts.push([min(m), 37.55, 127.02, 10, 0]);
  assert.equal(segment(pts, min(1440)).trips[0].mode, '자전거');
});

test('a long GPS gap that covers ground reads as subway', () => {
  const t0 = Date.UTC(2026, 0, 1, 0, 0);
  const min = (m: number) => t0 + m * 60000;
  const pts: Point[] = [];
  for (let m = 0; m <= 30; m += 5) pts.push([min(m), 37.5, 127.0, 10, 0]);
  for (let m = 55; m <= 120; m += 5) pts.push([min(m), 37.56, 127.03, 10, 0]);
  const { trips } = segment(pts, min(1440));
  assert.equal(trips[0].mode, '지하철');
});

test('phone sessions group into blocks with per-app totals', async () => {
  const { phoneBlocks, lanes } = await import('../src/lib/layout');
  const it = (t: string, s: number, e: number) => ({ id: `${t}${s}`, t, s, e, place: '', tr: '' });
  const list = [it('Chrome', 600, 610), it('Claude', 612, 640), it('Chrome', 641, 645), it('YouTube', 720, 760), it('Telegram', 762, 765)];
  const blocks = phoneBlocks(list, 10, 22);
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks[0].apps.map((a) => [a.app, a.min, a.count]), [['Claude', 28, 1], ['Chrome', 14, 2]]);
  assert.equal(blocks[1].e, 765);
  // Two short items 5 minutes apart overlap on screen when drawn 22 minutes tall, so they get two lanes.
  const placed = lanes([it('a', 600, 603), it('b', 605, 608)], 22);
  assert.deepEqual(placed.map((p) => p.lanes), [2, 2]);
  assert.deepEqual(lanes([it('a', 600, 603), it('b', 605, 608)], 0).map((p) => p.lanes), [1, 1]);
});

test('todos: open items newest first, finished ones after, most recently finished first', async () => {
  const { sortTodos } = await import('../src/lib/todos');
  const t = (id: string, createdAt: number, done = false, doneAt?: number) => ({ id, text: id, createdAt, done, doneAt });
  const { open, done } = sortTodos([t('a', 1), t('b', 3), t('c', 2, true, 10), t('d', 4, true, 20)]);
  assert.deepEqual(open.map((x) => x.id), ['b', 'a']);
  assert.deepEqual(done.map((x) => x.id), ['d', 'c']);
});
