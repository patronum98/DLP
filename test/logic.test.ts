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
  assert.deepEqual(
    S.plans.map((x) => x.st),
    ['done', 'miss'],
  );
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
  assert.deepEqual(
    blocks[0].apps.map((a) => [a.app, a.min, a.count]),
    [
      ['Claude', 28, 1],
      ['Chrome', 14, 2],
    ],
  );
  assert.equal(blocks[1].e, 765);
  // Two short items 5 minutes apart overlap on screen when drawn 22 minutes tall, so they get two lanes.
  const placed = lanes([it('a', 600, 603), it('b', 605, 608)], 22);
  assert.deepEqual(
    placed.map((p) => p.lanes),
    [2, 2],
  );
  assert.deepEqual(
    lanes([it('a', 600, 603), it('b', 605, 608)], 0).map((p) => p.lanes),
    [1, 1],
  );
});

test('todos: open items newest first, finished ones after, most recently finished first', async () => {
  const { sortTodos } = await import('../src/lib/todos');
  const t = (id: string, createdAt: number, done = false, doneAt?: number) => ({ id, text: id, createdAt, done, doneAt });
  const { open, done } = sortTodos([t('a', 1), t('b', 3), t('c', 2, true, 10), t('d', 4, true, 20)]);
  assert.deepEqual(
    open.map((x) => x.id),
    ['b', 'a'],
  );
  assert.deepEqual(
    done.map((x) => x.id),
    ['d', 'c'],
  );
});

test('todos: nearest deadline first, then no deadline; deadline labels', async () => {
  const { sortTodos, dueLabel } = await import('../src/lib/todos');
  const t = (id: string, createdAt: number, due?: string) => ({ id, text: id, createdAt, done: false, due });
  assert.deepEqual(
    sortTodos([t('none', 9), t('late', 1, '2026-12-01'), t('soon', 2, '2026-12-10'), t('later', 3, '2026-12-20')]).open.map((x) => x.id),
    ['late', 'soon', 'later', 'none'],
  );
  assert.deepEqual(dueLabel('2026-12-10', '2026-12-10'), { text: '오늘까지', tone: 'soon' });
  assert.equal(dueLabel('2026-12-11', '2026-12-10').text, '내일까지');
  assert.equal(dueLabel('2026-12-13', '2026-12-10').text, 'D-3 · 12/13(일)까지');
  assert.equal(dueLabel('2026-12-08', '2026-12-10').tone, 'late');
});

test('period ranges and feedback totals', async () => {
  const { periodRange, shiftPeriod, aggregate, periodBrief, emptyReflection } = await import('../src/lib/period');
  const w = periodRange('week', '2026-12-08');
  assert.equal(w.start, '2026-12-06');
  assert.equal(w.end, '2026-12-12');
  assert.equal(w.dates.length, 7);
  assert.equal(w.key, 'week:2026-12-06');
  assert.equal(periodRange('week', '2026-12-31').label, '2026년 12월 27일 – 1월 2일');
  assert.equal(periodRange('month', '2026-02-14').dates.length, 28);
  assert.equal(periodRange('year', '2026-07-01').dates.length, 365);
  assert.equal(shiftPeriod('month', '2026-01-31', 1), '2026-02-01');
  assert.equal(shiftPeriod('year', '2026-05-05', -1), '2025-01-01');

  const day = (plan: [number, number, string][], act: [number, number, string][]) => {
    const d = emptyDay();
    d.plan = plan.map(([s, e, t], i) => ({ id: `p${i}`, s, e, t, place: '', tr: '' }));
    d.act = act.map(([s, e, t], i) => ({ id: `a${i}`, s, e, t, place: '', tr: '' }));
    return d;
  };
  const days = {
    '2026-12-06': day([[600, 660, '운동']], [[600, 660, '운동']]),
    '2026-12-07': day([[600, 660, '운동']], [[900, 960, '게임']]),
    '2026-12-08': day([[600, 660, '운동']], [[600, 660, '운동']]),
  };
  const A = aggregate(w, days, '2026-12-08');
  assert.equal(A.elapsed, 3);
  assert.equal(A.recordedDays, 3);
  assert.equal(A.judged, 3);
  assert.equal(A.done, 2);
  assert.equal(A.miss, 1);
  assert.deepEqual(A.topPlans[0], { t: '운동', n: 3, done: 2 });
  assert.equal(A.topUnplanned[0].t, '게임');
  assert.equal(A.bars.length, 7);
  assert.equal(A.bars[3].score, null);
  assert.equal(A.best?.date, '2026-12-06');
  assert.equal(A.worst?.date, '2026-12-07');
  assert.equal(aggregate(periodRange('year', '2026-12-08'), days, '2026-12-08').bars[11].score != null, true);
  assert.match(periodBrief(A, emptyReflection()), /운동 3번 중 2번 지킴/);
});

test('past plans: all of an earlier day, the ended ones today, none of a later day', async () => {
  const { pastPlans } = await import('../src/lib/past');
  const it = (id: string, s: number, e: number) => ({ id, s, e, t: id, place: '', tr: '' });
  const plans = [it('a', 540, 600), it('b', 600, 720), it('c', 900, 960)];
  assert.deepEqual(
    pastPlans(plans, '2026-12-09', '2026-12-10', 650).map((x) => x.id),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(
    pastPlans(plans, '2026-12-10', '2026-12-10', 720).map((x) => x.id),
    ['a', 'b'],
  );
  assert.deepEqual(pastPlans(plans, '2026-12-11', '2026-12-10', 720), []);
});

test('alerts: plans ahead get one before they start, to-do reminders at their time, soonest first', async () => {
  const { planAlerts, todoAlerts, soonest, remindLabel, toRemind, leadLabel } = await import('../src/lib/alerts');
  const it = (id: string, s: number, alarm?: number) => ({ id, s, e: s + 60, t: id, place: '', tr: '', ...(alarm === undefined ? {} : { alarm }) });
  const day = { ...emptyDay(), plan: [it('early', 480), it('gym', 900), it('quiet', 960, -1), it('call', 1020, 0)] };
  const now = new Date(2026, 11, 14, 10, 0).getTime();
  const a = planAlerts([{ date: '2026-12-14', day }], 10, now);
  assert.deepEqual(
    a.map((x) => [x.title, new Date(x.at).getHours() * 60 + new Date(x.at).getMinutes(), x.body]),
    [
      ['gym', 890, '10분 뒤 시작 · 15:00–16:00'],
      ['call', 1020, '지금 시작해요 · 17:00–18:00'],
    ],
  );
  assert.equal(planAlerts([{ date: '2026-12-14', day }], null, now).length, 1, 'off by setting, the plan with its own time still rings');
  const todos = [
    { id: '1', text: '보고서', done: false, createdAt: 1, remind: toRemind('2026-12-15', 540) },
    { id: '2', text: '끝난 일', done: true, createdAt: 1, remind: toRemind('2026-12-15', 540) },
    { id: '3', text: '지난 알림', done: false, createdAt: 1, remind: toRemind('2026-12-14', 480) },
  ];
  assert.deepEqual(
    todoAlerts(todos, now).map((x) => x.body),
    ['보고서'],
  );
  assert.deepEqual(
    soonest([...todoAlerts(todos, now), ...a], 2).map((x) => x.title),
    ['gym', 'call'],
  );
  assert.equal(remindLabel(toRemind('2026-12-15', 540), '2026-12-14'), '내일 오전 9:00');
  assert.equal(remindLabel(toRemind('2026-12-18', 1290), '2026-12-14'), '12/18(금) 오후 9:30');
  assert.deepEqual([0, 10, 60, 1440].map(leadLabel), ['정시', '10분 전', '1시간 전', '1일 전']);
});

test('backup: everything but phone-only keys goes in, and comes back out with a summary', async () => {
  const { makeBackup, readBackup, backupFileName } = await import('../src/lib/backupFormat');
  const now = new Date(2026, 11, 14, 9, 30);
  const text = makeBackup(
    [
      ['day:2026-12-13', '{"plan":[]}'],
      ['day:2026-12-14', '{"plan":[]}'],
      ['todos', '[{"id":"a"},{"id":"b"}]'],
      ['notify:tap', 'x'],
      ['empty', null],
    ],
    now,
  );
  const { backup, summary } = readBackup(text);
  assert.deepEqual(Object.keys(backup.data).sort(), ['day:2026-12-13', 'day:2026-12-14', 'todos']);
  assert.deepEqual([summary.days, summary.todos, summary.keys], [2, 2, 3]);
  assert.equal(backupFileName(now), 'haru-backup-2026-12-14.json');
  assert.throws(() => readBackup('not json'), /백업 파일이 아니에요/);
  assert.throws(() => readBackup('{"app":"other","data":{}}'), /하루 기록장 백업 파일이 아니에요/);
});

test('calendar: timed events become plans on their day; deletions and edits made here are kept', async () => {
  const { eventsToItems, mergeCalendar } = await import('../src/lib/calendarMap');
  const ev = (id: string, s: Date, e: Date, extra = {}) => ({ id, calendarId: 'g', title: id, startDate: s, endDate: e, allDay: false, ...extra });
  const byDate = eventsToItems(
    [
      ev('회의', new Date(2026, 11, 14, 10, 0), new Date(2026, 11, 14, 11, 30)),
      ev('여행', new Date(2026, 11, 14, 0, 0), new Date(2026, 11, 15, 0, 0), { allDay: true }),
      ev('야간', new Date(2026, 11, 14, 23, 0), new Date(2026, 11, 15, 1, 0)),
      ev('취소', new Date(2026, 11, 15, 9, 0), new Date(2026, 11, 15, 10, 0), { status: 'canceled' }),
    ],
    { g: { title: '구글', color: '#33B679' } },
  );
  assert.deepEqual([...byDate.keys()], ['2026-12-14']);
  const items = byDate.get('2026-12-14')!;
  assert.deepEqual(
    items.map((x) => [x.t, x.s, x.e, x.cal, x.color, x.alarm]),
    [
      ['회의', 600, 690, '구글', '#33B679', -1],
      ['야간', 1380, 1500, '구글', '#33B679', -1],
    ],
  );
  const mine = { id: 'm1', s: 540, e: 600, t: '내 계획', place: '', tr: '' };
  let day = { ...emptyDay(), plan: [mine] };
  day = mergeCalendar(day, items)!;
  assert.deepEqual(
    day.plan.map((x) => x.t),
    ['내 계획', '회의', '야간'],
  );
  assert.equal(mergeCalendar(day, items), null, 'no change, no save');
  day = { ...day, dismissed: [items[1].id], overrides: { [items[0].id]: { t: '팀 회의' } } };
  assert.deepEqual(
    mergeCalendar(day, items)!.plan.map((x) => x.t),
    ['내 계획', '팀 회의'],
  );
});
