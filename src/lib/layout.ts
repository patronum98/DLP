import type { Item } from './types';

export type Placed = { x: Item; lane: number; lanes: number };

/**
 * Side-by-side lanes only inside a cluster of overlapping items, so one overlap does not narrow the whole column.
 * `minLen` is the shortest an item is drawn, in minutes: two short items that do not overlap in time can still
 * overlap on screen, so they are laid out by the length they are drawn at.
 */
export function lanes(list: Item[], minLen = 0): Placed[] {
  const sorted = [...list].sort((a, b) => a.s - b.s);
  const out: Placed[] = [];
  let group: Placed[] = [];
  let ends: number[] = [];
  let groupEnd = -1;
  const flush = () => {
    for (const g of group) g.lanes = ends.length;
    out.push(...group);
    group = [];
    ends = [];
  };
  for (const x of sorted) {
    const end = x.s + Math.max(x.e - x.s, minLen);
    if (group.length && x.s >= groupEnd) flush();
    let lane = ends.findIndex((e) => e <= x.s);
    if (lane < 0) {
      lane = ends.length;
      ends.push(0);
    }
    ends[lane] = end;
    groupEnd = group.length ? Math.max(groupEnd, end) : end;
    group.push({ x, lane, lanes: 1 });
  }
  flush();
  return out;
}

export type AppUse = { app: string; min: number; count: number };

/** Minutes and number of sessions per app, most used first. */
export function appTotals(list: Item[]): AppUse[] {
  const by = new Map<string, AppUse>();
  for (const x of list) {
    const a = by.get(x.t) ?? { app: x.t, min: 0, count: 0 };
    a.min += Math.max(0, x.e - x.s);
    a.count += 1;
    by.set(x.t, a);
  }
  return [...by.values()].sort((a, b) => b.min - a.min || a.app.localeCompare(b.app));
}

export type PhoneBlock = { s: number; e: number; items: Item[]; apps: AppUse[] };

/**
 * Groups phone sessions that sit close together into one block, so a burst of short app switches
 * shows as one box of app tiles instead of a pile of overlapping one-line boxes.
 * Sessions join a block when the gap is under `gap` minutes, or when the block is still shorter
 * than `minLen` minutes (the shortest a box can be drawn).
 */
export function phoneBlocks(list: Item[], gap: number, minLen: number): PhoneBlock[] {
  const sorted = [...list].sort((a, b) => a.s - b.s);
  const blocks: { s: number; e: number; items: Item[] }[] = [];
  for (const x of sorted) {
    const b = blocks[blocks.length - 1];
    if (b && (x.s - b.e < gap || x.s < b.s + minLen)) {
      b.items.push(x);
      b.e = Math.max(b.e, x.e);
    } else blocks.push({ s: x.s, e: x.e, items: [x] });
  }
  return blocks.map((b) => ({ ...b, apps: appTotals(b.items) }));
}
