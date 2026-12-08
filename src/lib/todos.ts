import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { uid } from './time';

/** A to-do kept on the phone, outside any day. */
export type Todo = { id: string; text: string; done: boolean; createdAt: number; doneAt?: number };

const KEY = 'todos';
let cache: Todo[] | null = null;
const listeners = new Set<(t: Todo[]) => void>();

export async function loadTodos(): Promise<Todo[]> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v: unknown = raw ? JSON.parse(raw) : [];
    cache = Array.isArray(v) ? v.filter((x): x is Todo => !!x && typeof x.id === 'string' && typeof x.text === 'string') : [];
  } catch {
    cache = [];
  }
  return cache;
}

export async function saveTodos(list: Todo[]) {
  cache = list;
  listeners.forEach((fn) => fn(list));
  await AsyncStorage.setItem(KEY, JSON.stringify(list));
}

async function change(fn: (list: Todo[]) => Todo[]) {
  const before = await loadTodos();
  await saveTodos(fn(before));
  return before;
}

/** Each of these returns the list as it was, for undo. */
export const addTodo = (text: string) => change((l) => [{ id: uid(), text, done: false, createdAt: Date.now() }, ...l]);
export const toggleTodo = (id: string) => change((l) => l.map((t) => (t.id === id ? { ...t, done: !t.done, doneAt: t.done ? undefined : Date.now() } : t)));
export const editTodo = (id: string, text: string) => change((l) => l.map((t) => (t.id === id ? { ...t, text } : t)));
export const deleteTodo = (id: string) => change((l) => l.filter((t) => t.id !== id));
export const clearDone = () => change((l) => l.filter((t) => !t.done));

/** Open items first (newest on top), then finished ones (most recently finished on top). */
export function sortTodos(list: Todo[]) {
  const open = list.filter((t) => !t.done).sort((a, b) => b.createdAt - a.createdAt);
  const done = list.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  return { open, done };
}

export function useTodos() {
  const [list, setList] = useState<Todo[]>(cache ?? []);
  useEffect(() => {
    let live = true;
    loadTodos().then((l) => live && setList(l));
    const fn = (l: Todo[]) => live && setList(l);
    listeners.add(fn);
    return () => {
      live = false;
      listeners.delete(fn);
    };
  }, []);
  return list;
}
