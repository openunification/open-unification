// Hash-chained ledger helpers. Each entry stores prev_hash = sha256(canonical JSON of previous entry).
import crypto from 'node:crypto';
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
export const entryHash = (entry) => crypto.createHash('sha256').update(canonical(entry)).digest('hex');
