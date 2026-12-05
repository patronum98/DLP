import { useSyncExternalStore } from 'react';

import { today } from './time';

/** The day being viewed, shared by the Today and Review tabs. */
let current = today();
const subs = new Set<() => void>();

export function setSelected(d: string) {
  current = d;
  subs.forEach((f) => f());
}

export function useSelected() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => current,
  );
}
