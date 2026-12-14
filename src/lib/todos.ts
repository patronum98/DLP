import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { addDays, fromYmd, uid, WEEKDAY } from './time';

/**
 * The lists on the 계획하기 screen, kept on the phone outside any day:
 * to-dos (with a deadline), long-term goals (공부, 독서 …) and things not to do.
 */
export type Todo = {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
  doneAt?: number;
  /** Deadline, YYYY-MM-DD. */ due?: string;
  /** Reminder, "YYYY-MM-DDTHH:MM" local. */ remind?: string;
};
export type ListName = 'todos' | 'goals' | 'donts';

const cache: Partial<Record<ListName, Todo[]>> = {};
const listeners: Record<ListName, Set<(t: Todo[]) => void>> = { todos: new Set(), goals: new Set(), donts: new Set() };

export async function loadList(name: ListName): Promise<Todo[]> {
  const hit = cache[name];
  if (hit) return hit;
  let out: Todo[] = [];
  try {
    const raw = await AsyncStorage.getItem(name);
    const v: unknown = raw ? JSON.parse(raw) : [];
    out = Array.isArray(v) ? v.filter((x): x is Todo => !!x && typeof x.id === 'string' && typeof x.text === 'string') : [];
  } catch {
    // Unreadable storage: start the list empty rather than crash.
  }
  cache[name] = out;
  return out;
}

export async function saveList(name: ListName, list: Todo[]) {
  cache[name] = list;
  listeners[name].forEach((fn) => fn(list));
  await AsyncStorage.setItem(name, JSON.stringify(list));
}

async function change(name: ListName, fn: (list: Todo[]) => Todo[]) {
  const before = await loadList(name);
  await saveList(name, fn(before));
  return before;
}

/** Each of these returns the list as it was, for undo. */
export const addTodo = (name: ListName, text: string, due?: string) => change(name, (l) => [{ id: uid(), text, done: false, createdAt: Date.now(), ...(due ? { due } : {}) }, ...l]);
export const toggleTodo = (name: ListName, id: string) => change(name, (l) => l.map((t) => (t.id === id ? { ...t, done: !t.done, doneAt: t.done ? undefined : Date.now() } : t)));
export const editTodo = (name: ListName, id: string, patch: Partial<Pick<Todo, 'text' | 'due' | 'remind'>>) => change(name, (l) => l.map((t) => (t.id === id ? { ...t, ...patch } : t)));
export const deleteTodo = (name: ListName, id: string) => change(name, (l) => l.filter((t) => t.id !== id));
export const clearDone = (name: ListName) => change(name, (l) => l.filter((t) => !t.done));

/**
 * Open items first: those with the nearest deadline on top (overdue first), then the ones without a
 * deadline, newest first. Finished ones after, most recently finished first.
 */
export function sortTodos(list: Todo[]) {
  const open = list
    .filter((t) => !t.done)
    .sort((a, b) => {
      if (a.due !== b.due) {
        if (!a.due) return 1;
        if (!b.due) return -1;
        return a.due < b.due ? -1 : 1;
      }
      return b.createdAt - a.createdAt;
    });
  const done = list.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  return { open, done };
}

/** How a deadline reads: 오늘까지, 내일까지, D-3 · 12/13(일), 2일 지남. */
export function dueLabel(due: string, today: string): { text: string; tone: 'late' | 'soon' | 'later' } {
  const days = Math.round((fromYmd(due).getTime() - fromYmd(today).getTime()) / 864e5);
  const d = fromYmd(due);
  const date = `${d.getMonth() + 1}/${d.getDate()}(${WEEKDAY[d.getDay()]})`;
  if (days < 0) return { text: `${-days}일 지남 · ${date}`, tone: 'late' };
  if (days === 0) return { text: '오늘까지', tone: 'soon' };
  if (days === 1) return { text: '내일까지', tone: 'soon' };
  return { text: `D-${days} · ${date}까지`, tone: 'later' };
}

/** Quick picks in the deadline sheet. */
export function duePresets(today: string): { label: string; date: string }[] {
  const dow = fromYmd(today).getDay();
  return [
    { label: '오늘', date: today },
    { label: '내일', date: addDays(today, 1) },
    { label: '이번 주', date: addDays(today, 6 - dow) },
    { label: '다음 주', date: addDays(today, 7) },
    { label: '한 달 뒤', date: addDays(today, 30) },
  ];
}

/** After a restore: forget cached lists and show the stored ones. */
export async function reloadLists() {
  for (const name of ['todos', 'goals', 'donts'] as const) {
    delete cache[name];
    const l = await loadList(name);
    listeners[name].forEach((fn) => fn(l));
  }
}

/** Called after any change to a list. */
export function onListChange(name: ListName, fn: (t: Todo[]) => void) {
  listeners[name].add(fn);
  return () => void listeners[name].delete(fn);
}

export function useList(name: ListName) {
  const [list, setList] = useState<Todo[]>(cache[name] ?? []);
  useEffect(() => {
    let live = true;
    loadList(name).then((l) => live && setList(l));
    const fn = (l: Todo[]) => live && setList(l);
    listeners[name].add(fn);
    return () => {
      live = false;
      listeners[name].delete(fn);
    };
  }, [name]);
  return list;
}
