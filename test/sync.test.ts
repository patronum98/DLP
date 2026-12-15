import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planSync, type RemoteRow, type SyncState } from '../src/lib/cloudPlan';

/** A pretend server and phones, run through planSync the way src/lib/cloud.ts does. */
function world() {
  const server = new Map<string, RemoteRow>();
  let clock = 0;
  const stamp = () => `2026-12-15T00:00:${String(clock++).padStart(2, '0')}.000000+00:00`;
  const phone = () => {
    const store: Record<string, string> = {};
    let state: SyncState = { user: 'u', cursor: null, hashes: {} };
    let last = { pushes: 0, writes: 0 };
    const sync = () => {
      // Overlap: also re-read the newest row already seen.
      const remote = [...server.values()].filter((r) => !state.cursor || r.updated_at >= state.cursor);
      const plan = planSync({ ...store }, remote, state);
      for (const [k, v] of Object.entries(plan.writes)) if (v == null) delete store[k];
      else store[k] = v;
      for (const p of plan.pushes) server.set(p.key, { key: p.key, value: p.value, updated_at: stamp() });
      state = plan.state;
      last = { pushes: plan.pushes.length, writes: Object.keys(plan.writes).length };
      return last;
    };
    return { store, sync };
  };
  return { server, phone };
}

const day = (plan: { id: string; t: string }[], extra: object = {}) =>
  JSON.stringify({ plan: plan.map((x) => ({ ...x, s: 600, e: 660, place: '', tr: '' })), act: [], phone: [], memo: '', diary: '', checks: {}, dismissed: [], overrides: {}, ...extra });
const titles = (raw: string) => JSON.parse(raw).plan.map((x: { t: string }) => x.t);

test('sync: records go up from one phone and down to another, then nothing more moves', () => {
  const w = world();
  const a = w.phone();
  const b = w.phone();
  a.store['day:2026-12-15'] = day([{ id: '1', t: '운동' }]);
  a.store['todos'] = JSON.stringify([{ id: 't1', text: '장보기', done: false }]);
  a.store['welcome:done'] = '1';
  a.store['sync:state'] = 'x';
  assert.equal(a.sync().pushes, 2);
  assert.equal(w.server.has('welcome:done'), false, 'phone-only keys stay on the phone');
  b.sync();
  assert.deepEqual(titles(b.store['day:2026-12-15']), ['운동']);
  assert.equal(b.store['todos'], a.store['todos']);
  assert.deepEqual(a.sync(), { pushes: 0, writes: 0 });
  assert.deepEqual(b.sync(), { pushes: 0, writes: 0 });
});

test('sync: an edit and a deletion on one phone reach the other', () => {
  const w = world();
  const a = w.phone();
  const b = w.phone();
  a.store['todos'] = JSON.stringify([{ id: 't1', text: '장보기' }]);
  a.store['fb:week:2026-W50'] = '{"good":"좋았어"}';
  a.sync();
  b.sync();
  b.store['todos'] = JSON.stringify([{ id: 't1', text: '장보기', done: true }]);
  delete b.store['fb:week:2026-W50'];
  b.sync();
  a.sync();
  assert.equal(JSON.parse(a.store['todos'])[0].done, true);
  assert.equal(a.store['fb:week:2026-W50'], undefined);
  assert.deepEqual(a.sync(), { pushes: 0, writes: 0 });
});

test('sync: the same day changed on both phones keeps both sets of plans', () => {
  const w = world();
  const a = w.phone();
  const b = w.phone();
  a.store['day:2026-12-16'] = day([{ id: '1', t: '회의' }]);
  a.sync();
  b.sync();
  a.store['day:2026-12-16'] = day([{ id: '1', t: '회의' }, { id: '2', t: '점심' }]);
  b.store['day:2026-12-16'] = day([{ id: '1', t: '회의' }, { id: '3', t: '헬스' }], { memo: '피곤' });
  a.sync();
  b.sync();
  a.sync();
  assert.deepEqual(titles(b.store['day:2026-12-16']).sort(), ['점심', '헬스', '회의']);
  assert.equal(a.store['day:2026-12-16'], b.store['day:2026-12-16']);
  assert.equal(JSON.parse(a.store['day:2026-12-16']).memo, '피곤');
});

test('sync: plans from a phone calendar stay on that phone', () => {
  const w = world();
  const a = w.phone();
  const b = w.phone();
  a.store['day:2026-12-17'] = day([{ id: '1', t: '내 계획' }, { id: 'c-9-1', t: '구글 일정' }]);
  a.sync();
  assert.deepEqual(titles(w.server.get('day:2026-12-17')!.value!), ['내 계획']);
  b.sync();
  assert.deepEqual(titles(b.store['day:2026-12-17']), ['내 계획']);
  b.store['day:2026-12-17'] = day([{ id: '1', t: '내 계획' }, { id: '2', t: '추가' }]);
  b.sync();
  a.sync();
  assert.deepEqual(titles(a.store['day:2026-12-17']), ['내 계획', '추가', '구글 일정']);
  assert.deepEqual(a.sync(), { pushes: 0, writes: 0 });
});
