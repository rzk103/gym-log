/**
 * Small shared helpers: dates (always local time, never UTC), ids, rounding, HTML escaping.
 */

/** Today's date as 'YYYY-MM-DD' in local time. */
export function today() {
  return toISODate(new Date());
}

/** Date -> 'YYYY-MM-DD' (local). */
export function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 'YYYY-MM-DD' -> Date at local midnight. */
export function parseISODate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Add n days to an ISO date string. */
export function addDays(iso, n) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Whole days between two ISO dates (b - a). */
export function daysBetween(a, b) {
  return Math.round((parseISODate(b) - parseISODate(a)) / 86400000);
}

/** Monday of the week containing the given ISO date. */
export function weekStart(iso) {
  const d = parseISODate(iso);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return toISODate(d);
}

/** Human date, e.g. "Wed 9 Dec". */
export function fmtDate(iso, withYear = false) {
  const d = parseISODate(iso);
  const opts = { weekday: 'short', day: 'numeric', month: 'short' };
  if (withYear) opts.year = 'numeric';
  return d.toLocaleDateString('en-GB', opts);
}

/** Short unique id. */
export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Round to the nearest multiple of step (e.g. 2.5). */
export function roundTo(x, step) {
  return Math.round(x / step) * step;
}

/** Format a number without useless decimals: 22.5 -> "22.5", 70 -> "70", 70.04 -> "70". */
export function fmtNum(x, maxDecimals = 1) {
  if (x == null || Number.isNaN(x)) return '–';
  const f = 10 ** maxDecimals;
  return String(Math.round(x * f) / f);
}

/** Escape text for safe insertion into HTML. */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** Lowercase, strip accents, collapse whitespace. Used for fuzzy matching. */
export function normalizeText(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
