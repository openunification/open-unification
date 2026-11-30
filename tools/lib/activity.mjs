// Research activity feed. Every event is derived from an actual repository record (ledger entries, proposal review
// histories, research-notebook entries, validated relations, problem histories). Nothing is generated or padded.
// Live coordination events (investigations started or handed off) are added client-side from the coordination log.
// Private material is never included: session notes and local notes are not part of the feed.

export const EVENT_TYPES = {
  'problem-accepted': 'New research problem accepted',
  'proposal-review': 'Proposal review',
  'partial-result': 'Partial result accepted',
  'result-reproduced': 'Result independently reproduced',
  'formalization': 'Formalization accepted',
  'computational-result': 'Computational result accepted',
  'counterexample': 'Counterexample accepted',
  'review-completed': 'Scientific review completed',
  'problem-resolved': 'Open problem resolved',
  'dependency-established': 'Dependency established',
  'checkpoint-published': 'Research checkpoint published',
  'investigation-handed-off': 'Investigation handed off',
  'result-withdrawn': 'Result withdrawn',
  'correction': 'Correction accepted',
};

const TYPE_OF_AWARD = {
  'open-problem-solution': 'problem-resolved', 'subproblem-solution': 'problem-resolved', 'major-breakthrough': 'problem-resolved',
  lemma: 'partial-result', 'special-case': 'partial-result', 'approach-elimination': 'partial-result', 'complexity-reduction': 'partial-result', 'negative-result': 'partial-result', 'problem-decomposition': 'partial-result',
  counterexample: 'counterexample', replication: 'result-reproduced', formalization: 'formalization', 'benchmark-reproduction': 'formalization',
  'computational-result': 'computational-result', review: 'review-completed', 'literature-correction': 'correction', 'problem-curation': 'correction',
  'research-handoff': 'investigation-handed-off', 'problem-proposal': null,
};
const login = (s) => (String(s).match(/\(@([A-Za-z0-9-]+)\)$/) || [])[1] || null;

export function buildActivity({ ledger, byId, proposals, notebooks, tax }) {
  const ev = [];
  const where = (pid) => { const p = byId.get(pid); return p ? { problem: pid, category: p.category, section: tax.categories[p.category]?.section || null } : { problem: pid || null, category: null, section: null }; };
  for (const e of ledger) {
    if (e.demonstration) continue;
    if (e.action === 'reversal') { ev.push({ date: e.date, type: 'result-withdrawn', title: `Ledger entry #${e.reverses} was reversed`, ...where(e.problem), people: [], ref: `ledger#${e.seq}` }); continue; }
    const t = TYPE_OF_AWARD[e.type];
    if (!t) continue;
    ev.push({ date: e.date, type: t, title: `${e.type.replace(/-/g, ' ')} accepted on ${e.problem}`, ...where(e.problem), people: e.recipients.map((r) => r.github), ref: `ledger#${e.seq}` });
  }
  for (const { file, rec } of proposals) {
    for (const h of rec.review.history) {
      if (h.action === 'accept') ev.push({ date: h.date, type: 'problem-accepted', title: `New research problem accepted: ${rec.title}`, ...where(rec.review.admitted_as), people: rec.attribution.contributors.map((c) => c.github).filter(Boolean), ref: file });
      else if (['start-review', 'decline', 'request-revision'].includes(h.action)) ev.push({ date: h.date, type: 'proposal-review', title: `Proposal "${rec.title}": ${h.action.replace(/-/g, ' ')}`, ...where(rec.parent), category: rec.category, section: tax.categories[rec.category]?.section || null, people: [rec.proposer], ref: file });
    }
  }
  for (const nb of notebooks) for (const e of nb.entries) {
    ev.push({ date: e.rec.date, type: e.rec.reservation ? 'investigation-handed-off' : 'checkpoint-published', title: `${e.rec.reservation ? 'Investigation handed off' : 'Research notes published'} on ${e.rec.problem}`, ...where(e.rec.problem), people: [e.rec.submitter], ref: e.path });
  }
  for (const p of byId.values()) for (const r of p.relations || []) {
    if (r.status === 'validated') ev.push({ date: r.validated_on || r.date, type: 'dependency-established', title: `${p.id} ${r.kind.replace(/-/g, ' ')} ${r.target}`, ...where(p.id), people: [r.proposed_by], ref: `problems/${p.category}/${p.id}.json` });
  }
  return ev.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

export function atom({ title, id, link, events, updated, linkFor }) {
  const x = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<title>${x(title)}</title><id>${x(id)}</id><link href="${x(link)}"/><updated>${x(updated)}</updated>
${events.slice(0, 100).map((e, i) => `<entry><title>${x(e.title)}</title><id>${x(`${id}#${e.date}-${e.ref}-${i}`)}</id><updated>${x(`${e.date}T00:00:00Z`)}</updated><link href="${x(linkFor(e))}"/><category term="${x(e.type)}"/><summary>${x(`${EVENT_TYPES[e.type] || e.type}${e.people.length ? ` · ${e.people.map((p) => `@${p}`).join(', ')}` : ''}`)}</summary></entry>`).join('\n')}
</feed>
`;
}
