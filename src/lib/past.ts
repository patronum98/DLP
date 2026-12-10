import type { Item } from './types';

/**
 * Plans that are over: every plan of a day before today, and today's plans that have ended.
 * Future days have none.
 */
export function pastPlans(plans: Item[], date: string, today: string, now: number): Item[] {
  if (date < today) return plans;
  if (date > today) return [];
  return plans.filter((p) => p.e <= now);
}
