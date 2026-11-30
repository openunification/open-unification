import { allocate } from './ledger.mjs';
// Computes leaderboard and statistics purely from the ledger + repository data.
// Demonstration entries are kept in the ledger for auditability but excluded from rankings and counts
// of verified contributions.
export const CATEGORY_OF_TYPE = {
  'open-problem-solution': 'research', 'subproblem-solution': 'research', 'lemma': 'research', 'counterexample': 'research', 'major-breakthrough': 'research',
  'formalization': 'formalization', 'benchmark-reproduction': 'formalization',
  'computational-result': 'computational',
  'literature-correction': 'curation', 'problem-curation': 'curation', 'review': 'curation',
};

export function computeLeaderboard(ledger, problemsById, { includeDemo = false } = {}) {
  const reversed = new Set(ledger.filter((e) => e.action === 'reversal').map((e) => e.reverses));
  const people = new Map();
  const get = (login) => {
    const k = login.toLowerCase();
    if (!people.has(k)) people.set(k, { github: login, points: 0, accepted: 0, research: 0, formalization: 0, computational: 0, curation: 0, byCategory: {}, byYear: {}, entries: [] });
    return people.get(k);
  };
  for (const e of ledger) {
    if (e.demonstration && !includeDemo) continue;
    if (e.action !== 'award' && e.action !== 'reversal') continue;
    const award = e.action === 'award' ? e : ledger[e.reverses - 1];
    const kind = CATEGORY_OF_TYPE[award.type] || 'other';
    const cat = problemsById.get(award.problem)?.category || 'unknown';
    const year = e.date.slice(0, 4);
    for (const { github, points: pts } of allocate(e.points, e.recipients)) {
      const p = get(github);
      p.points += pts;
      p.byCategory[cat] = (p.byCategory[cat] || 0) + pts;
      p.byYear[year] = (p.byYear[year] || 0) + pts;
      if (e.action === 'award' && !reversed.has(e.seq)) { p.accepted += 1; p[kind] = (p[kind] || 0) + 1; }
      p.entries.push({ seq: e.seq, action: e.action, points: pts, problem: award.problem, type: award.type, date: e.date });
    }
  }
  return [...people.values()].sort((a, b) => b.points - a.points || a.github.localeCompare(b.github));
}

export function acceptedResults(ledger) {
  const reversed = new Set(ledger.filter((e) => e.action === 'reversal').map((e) => e.reverses));
  return ledger.filter((e) => e.action === 'award').map((e) => ({ ...e, reversed: reversed.has(e.seq) }));
}
