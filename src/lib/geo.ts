/** [epoch ms, lat, lon, accuracy m, speed m/s or -1] */
export type Point = [number, number, number, number, number];


const R = 6371000;
export function meters(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type Visit = { s: number; e: number; lat: number; lon: number };
export type Trip = { s: number; e: number; km: number; mode: string };

const STAY_RADIUS = 150;
const MIN_STAY = 8 * 60 * 1000;

/**
 * Stay-point detection: consecutive points within STAY_RADIUS of their running centre
 * for at least MIN_STAY form a visit. Gaps with no points while still (iOS pauses updates)
 * count as part of the stay until the first point that is somewhere else.
 */
export function segment(points: Point[], dayEndMs: number): { visits: Visit[]; trips: Trip[] } {
  const pts = [...points].sort((a, b) => a[0] - b[0]);
  const visits: Visit[] = [];
  let i = 0;
  while (i < pts.length) {
    let lat = pts[i][1];
    let lon = pts[i][2];
    let j = i + 1;
    while (j < pts.length && meters({ lat, lon }, { lat: pts[j][1], lon: pts[j][2] }) <= STAY_RADIUS) {
      const n = j - i + 1;
      lat += (pts[j][1] - lat) / n;
      lon += (pts[j][2] - lon) / n;
      j++;
    }
    const start = pts[i][0];
    let end = pts[j - 1][0];
    if (j < pts.length) {
      // Left between the last point here and the first point elsewhere; assume ~1.4 m/s walk-out.
      const next = pts[j];
      const away = meters({ lat, lon }, { lat: next[1], lon: next[2] });
      end = Math.max(end, next[0] - Math.min(next[0] - end, (away / 1.4) * 1000));
    } else {
      end = Math.max(end, Math.min(Date.now(), dayEndMs));
    }
    if (end - start >= MIN_STAY) {
      const last = visits[visits.length - 1];
      if (last && meters(last, { lat, lon }) <= STAY_RADIUS) last.e = end;
      else visits.push({ s: start, e: end, lat, lon });
    }
    i = j;
  }

  const trips: Trip[] = [];
  for (let k = 1; k < visits.length; k++) {
    const a = visits[k - 1];
    const b = visits[k];
    if (b.s - a.e < 60 * 1000) continue;
    const between = pts.filter((p) => p[0] > a.e && p[0] < b.s);
    let km = 0;
    let prev = { lat: a.lat, lon: a.lon };
    let longestGap = 0;
    let lastT = a.e;
    let topKmh = 0;
    for (const p of [...between, [b.s, b.lat, b.lon, 0, -1] as Point]) {
      const step = meters(prev, { lat: p[1], lon: p[2] });
      km += step / 1000;
      // Top speed from the device's own reading, or from short hops between fixes.
      if (p[4] >= 0) topKmh = Math.max(topKmh, p[4] * 3.6);
      const dt = (p[0] - lastT) / 3600000;
      if (dt > 0 && dt < 0.1) topKmh = Math.max(topKmh, step / 1000 / dt);
      prev = { lat: p[1], lon: p[2] };
      longestGap = Math.max(longestGap, p[0] - lastT);
      lastT = p[0];
    }
    const hours = (b.s - a.e) / 3600000;
    trips.push({ s: a.e, e: b.s, km, mode: guessMode(km / hours, longestGap / 60000, km, topKmh) });
  }
  return { visits, trips };
}

/**
 * A first guess the person can correct. Average speed alone cannot tell a city bus from a bike,
 * so the top speed decides: bikes rarely pass ~28 km/h, vehicles do between stops.
 * "Lost GPS for a while but covered ground" reads as the subway.
 */
export function guessMode(kmh: number, longestGapMin: number, km: number, topKmh = 0) {
  if (kmh < 7 && topKmh < 15) return '도보';
  if (longestGapMin >= 6 && km >= 2 && kmh >= 15) return '지하철';
  if (topKmh >= 28 || kmh >= 25) return '차·버스';
  return kmh < 7 ? '도보' : '자전거';
}

