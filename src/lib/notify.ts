/**
 * Puts the alerts from alerts.ts on the phone. The whole set is rebuilt whenever a plan, a to-do or
 * the alert settings change, and when the app comes to the front, so nothing stale is left to ring.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { DAILY, DEFAULT_NOTIFY, planAlerts, soonest, todoAlerts, type NotifySettings } from './alerts';
import { loadDay, onAnyDayChange } from './store';
import { addDays, today } from './time';
import { loadList, onListChange } from './todos';

/** The browser preview cannot ring the phone. */
export const canNotify = Platform.OS !== 'web';
const CHANNEL = 'reminders';
/** Days ahead whose plans are set up; opening the app moves the window on. */
const DAYS_AHEAD = 7;
/** iPhone keeps at most 64 waiting notifications. */
const MAX = 60;
const KEY = 'notify';

if (canNotify)
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });

let cached: NotifySettings | null = null;
const listeners = new Set<(s: NotifySettings) => void>();

export async function loadNotify(): Promise<NotifySettings> {
  if (cached) return cached;
  let v: Partial<NotifySettings> = {};
  try {
    v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}');
  } catch {
    // Unreadable: the defaults.
  }
  cached = { ...DEFAULT_NOTIFY, ...v };
  return cached;
}

export async function saveNotify(s: NotifySettings) {
  cached = s;
  listeners.forEach((fn) => fn(s));
  await AsyncStorage.setItem(KEY, JSON.stringify(s));
  syncSoon();
}

/** After a restore: read the alert settings again. */
export async function reloadNotify() {
  cached = null;
  const s = await loadNotify();
  listeners.forEach((fn) => fn(s));
  syncSoon();
}

export function useNotify() {
  const [s, setS] = useState<NotifySettings>(cached ?? DEFAULT_NOTIFY);
  useEffect(() => {
    let live = true;
    loadNotify().then((v) => live && setS(v));
    const fn = (v: NotifySettings) => live && setS(v);
    listeners.add(fn);
    return () => {
      live = false;
      listeners.delete(fn);
    };
  }, []);
  return s;
}

/** 'granted', 'denied' (turned off in the phone's settings) or 'ask' (not asked yet). */
export async function permission(): Promise<'granted' | 'denied' | 'ask'> {
  if (!canNotify) return 'denied';
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'ask' : 'denied';
}

/** Asks for permission when it has not been answered yet; true when alerts can be shown. */
export async function askPermission() {
  if (!canNotify) return false;
  if ((await permission()) === 'granted') return true;
  const p = await Notifications.requestPermissionsAsync();
  if (p.granted) syncSoon();
  return p.granted;
}

async function channel() {
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: '일정 · 리마인드 알림',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
    });
}

let running: Promise<void> | null = null;
let again = false;
async function sync() {
  if (!canNotify || (await permission()) !== 'granted') return;
  await channel();
  const s = await loadNotify();
  const t = today();
  const days = await Promise.all(Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => addDays(t, i)).map(async (date) => ({ date, day: await loadDay(date) })));
  const daily = DAILY.filter((d) => s[d.key].on);
  const now = Date.now();
  const alerts = soonest([...planAlerts(days, s.planLead, now), ...todoAlerts(await loadList('todos'), now)], MAX - daily.length);

  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const a of alerts)
    await Notifications.scheduleNotificationAsync({
      content: { title: a.title, body: a.body, data: { url: a.url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: a.at, channelId: CHANNEL },
    });
  for (const d of daily)
    await Notifications.scheduleNotificationAsync({
      content: { title: d.title, body: d.body, data: { url: d.url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: Math.floor(s[d.key].min / 60), minute: s[d.key].min % 60, channelId: CHANNEL },
    });
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Rebuild the alerts shortly; many quick changes make one rebuild. */
export function syncSoon() {
  if (!canNotify) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (running) {
      again = true;
      return;
    }
    running = sync()
      .catch(() => {})
      .finally(() => {
        running = null;
        if (again) {
          again = false;
          syncSoon();
        }
      });
  }, 800);
}

/** A test alert a few seconds from now, so the user can see alerts work. */
export async function testAlert() {
  if (!(await askPermission())) return false;
  await channel();
  await Notifications.scheduleNotificationAsync({
    content: { title: '알림이 잘 와요', body: '일정 알림과 리마인드가 이렇게 떠요.', data: { url: '/settings' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL },
  });
  return true;
}

/** Opens the screen an alert is about. */
async function open(r: Notifications.NotificationResponse | null) {
  if (!r) return;
  // The last tap is remembered across launches; act on each tap once.
  const id = `${r.notification.request.identifier}:${r.notification.date}`;
  if ((await AsyncStorage.getItem('notify:tap').catch(() => null)) === id) return;
  await AsyncStorage.setItem('notify:tap', id).catch(() => {});
  const url = r.notification.request.content.data?.url;
  if (typeof url === 'string') router.navigate((url.includes('?') ? `${url}&at=${Date.now()}` : url) as Href);
}

/**
 * Once, at the app's root: keeps the alerts in step with plans,
 * to-dos and the clock, and opens the right screen when an alert is tapped.
 */
export function useAlerts() {
  useEffect(() => {
    if (!canNotify) return;
    // Basic mode: never asks here. The welcome sheet, 설정 and a to-do's ⏰ ask when the person wants alerts.
    syncSoon();
    const offs = [onAnyDayChange(syncSoon), onListChange('todos', syncSoon)];
    const app = AppState.addEventListener('change', (st) => st === 'active' && syncSoon());
    const tap = Notifications.addNotificationResponseReceivedListener((r) => void open(r));
    // The app was opened by tapping an alert.
    Notifications.getLastNotificationResponseAsync().then(open, () => {});
    return () => {
      offs.forEach((off) => off());
      app.remove();
      tap.remove();
    };
  }, []);
}
