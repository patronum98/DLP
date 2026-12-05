import type { Item } from './types';

export const key = (s: string) => s.replace(/[\s·.,!~\-]/g, '').toLowerCase();

/** Loose title match: one contains the other, or they share a two-letter chunk ("프로젝트 작업" ~ "프로젝트"). */
export function sim(a: string, b: string) {
  const x = key(a);
  const y = key(b);
  if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  for (let i = 0; i < x.length - 1; i++) if (y.includes(x.slice(i, i + 2))) return true;
  return false;
}

export const overlap = (a: { s: number; e: number }, b: { s: number; e: number }) =>
  Math.max(0, Math.min(a.e, b.e) - Math.max(a.s, b.s));

export const minutes = (list: Item[]) => list.reduce((s, x) => s + x.e - x.s, 0);
