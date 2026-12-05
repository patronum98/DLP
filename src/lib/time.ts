export const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date as YYYY-MM-DD (never toISOString, which is UTC). */
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const fromYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (s: string, n: number) => {
  const d = fromYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};

export const today = () => ymd(new Date());

/** Minutes → "HH:MM" (wraps past midnight). */
export const fm = (m: number) => {
  const r = Math.round(m);
  return `${pad(Math.floor(r / 60) % 24)}:${pad(((r % 60) + 60) % 60)}`;
};

export const dur = (m: number) => {
  const r = Math.round(m);
  if (r < 60) return `${r}분`;
  const h = Math.floor(r / 60);
  const rest = r % 60;
  return `${h}시간${rest ? ` ${rest}분` : ''}`;
};

export const hm = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};

/** Minutes since local midnight now, or a sentinel for past/future days. */
export const nowMin = (day: string) => {
  const t = today();
  if (day < t) return 1e9;
  if (day > t) return -1;
  const n = new Date();
  return n.getHours() * 60 + n.getMinutes();
};

export const WEEKDAY = '일월화수목금토';

export const uid = () => Math.random().toString(36).slice(2, 10);
