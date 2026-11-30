// Hash-chained ledger helpers. Each entry stores prev_hash = sha256(canonical JSON of previous entry).
import crypto from 'node:crypto';
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
export const entryHash = (entry) => crypto.createHash('sha256').update(canonical(entry)).digest('hex');

// Splits integer `points` among recipients by share using the largest-remainder method, so the parts always sum
// exactly to `points` and a reversal (same recipients, negated points) nets to exactly zero (audit M5).
export function allocate(points, recipients) {
  const sign = points < 0 ? -1 : 1;
  const total = Math.abs(points);
  const raw = recipients.map((r, i) => ({ i, github: r.github, exact: total * r.share }));
  raw.forEach((x) => { x.base = Math.floor(x.exact + 1e-9); x.frac = x.exact - x.base; });
  let rest = total - raw.reduce((s, x) => s + x.base, 0);
  [...raw].sort((a, b) => b.frac - a.frac || a.i - b.i).forEach((x) => { if (rest > 0) { x.base += 1; rest -= 1; } });
  return raw.map((x) => ({ github: x.github, points: sign * x.base }));
}
