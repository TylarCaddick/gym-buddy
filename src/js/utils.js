// Small shared helpers: DOM shortcuts, dates, numbers, HTML escaping.

export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const round1 = (n) => Math.round(n * 10) / 10;
export const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const sum = (arr) => arr.reduce((a, b) => a + (b || 0), 0);

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- Dates (always 'YYYY-MM-DD' strings in local time) ---------- */
export const DAY = 86400000;

export function toISO(d) {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 10);
}
export const todayISO = () => toISO(new Date());

export function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / DAY);

export function fmtDate(s, opts = { month: 'short', day: 'numeric', year: 'numeric' }) {
  return parseISO(s).toLocaleDateString(undefined, opts);
}
export const fmtShort = (s) => fmtDate(s, { month: 'short', day: 'numeric' });

export function weekStart(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // weeks start Monday
  return x;
}

export function relativeDay(iso) {
  const diff = daysBetween(iso, todayISO());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff > 1 && diff < 7) return `${diff} days ago`;
  return fmtShort(iso);
}

export function fmtNum(n, digits = 0) {
  if (n == null || isNaN(n)) return '–';
  return n.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
