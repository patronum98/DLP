import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { meters, segment, type Point } from './geo';
import { loadSettings, type SavedPlace } from './store';
import { fromYmd, ymd } from './time';

/**
 * Background location, the way a timeline app does it:
 * the OS hands us batches of points, we store them per day, and later turn them
 * into "stayed at a place" visits and "moved between places" trips.
 */
export const LOCATION_TASK = 'haru-location';

export type { Point } from './geo';

const ptsKey = (date: string) => `pts:${date}`;

// Must run at module scope so the OS can deliver points while the app is in the background or closed.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const byDay = new Map<string, Point[]>();
  for (const l of data.locations) {
    if ((l.coords.accuracy ?? 999) > 150) continue;
    const date = ymd(new Date(l.timestamp));
    const list = byDay.get(date) ?? [];
    list.push([l.timestamp, l.coords.latitude, l.coords.longitude, l.coords.accuracy ?? 0, l.coords.speed ?? -1]);
    byDay.set(date, list);
  }
  for (const [date, add] of byDay) {
    const prev = await loadPoints(date);
    await AsyncStorage.setItem(ptsKey(date), JSON.stringify([...prev, ...add]));
  }
});

export async function loadPoints(date: string): Promise<Point[]> {
  try {
    const raw = await AsyncStorage.getItem(ptsKey(date));
    return raw ? (JSON.parse(raw) as Point[]) : [];
  } catch {
    return [];
  }
}

/** Asks for "always" location and starts background tracking. Returns a reason when it cannot. */
export async function startTracking(): Promise<string | null> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return '위치 권한이 필요해요.';
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') return '"항상 허용"으로 바꿔야 앱을 닫아도 동선이 기록돼요. 휴대폰 설정 > 앱 > 하루 기록장 > 위치에서 바꿀 수 있어요.';
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) return null;
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.Balanced,
    distanceInterval: 60,
    timeInterval: 3 * 60 * 1000,
    deferredUpdatesInterval: 5 * 60 * 1000,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.Other,
    showsBackgroundLocationIndicator: false,
    foregroundService: {
      notificationTitle: '하루 기록장',
      notificationBody: '오늘의 동선을 기록하고 있어요',
      notificationColor: '#2a44e8',
    },
  });
  return null;
}

export async function stopTracking() {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
}

export async function isTracking() {
  try {
    return await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    return false;
  }
}

/* ---------- naming places ---------- */

const geoCache = new Map<string, string>();

/** Saved place within its radius first, then the OS reverse geocoder (cached by ~100 m cell). */
export async function placeName(lat: number, lon: number, saved: SavedPlace[]): Promise<string> {
  const hit = saved.find((p) => meters(p, { lat, lon }) <= p.radius);
  if (hit) return hit.name;
  const cell = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const known = geoCache.get(cell) ?? (await AsyncStorage.getItem(`geo:${cell}`));
  if (known) {
    geoCache.set(cell, known);
    return known;
  }
  try {
    const [g] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
    const name = (g && (g.name && !/^\d/.test(g.name) ? g.name : g.street || g.district || g.city)) || '머문 곳';
    geoCache.set(cell, name);
    await AsyncStorage.setItem(`geo:${cell}`, name);
    return name;
  } catch {
    return '머문 곳';
  }
}

export async function currentPosition() {
  const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { lat: p.coords.latitude, lon: p.coords.longitude };
}

export async function visitsFor(date: string) {
  const start = fromYmd(date).getTime();
  const end = start + 24 * 3600 * 1000;
  const [points, settings] = await Promise.all([loadPoints(date), loadSettings()]);
  const { visits, trips } = segment(points, end);
  const named = [];
  for (const v of visits) named.push({ ...v, name: await placeName(v.lat, v.lon, settings.places) });
  return { visits: named, trips, dayStart: start };
}
