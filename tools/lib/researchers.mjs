// Scientific record of each researcher, computed only from repository data: Contribution Score (the reviewed
// ledger), Research Impact (actual recorded relationships between results), research distinctions, contributions with
// their artifacts and verification evidence, proposals, reviews and collaborators. Research Points are NOT used here:
// participation is reported separately and never affects these numbers.
import { readJSON, loadProblems, loadLedger, loadSubmissions } from './data.mjs';
import { computeLeaderboard } from './scoring.mjs';
import { allocate } from './ledger.mjs';
import { loadNotebooks, loadProfiles } from './notebooks.mjs';
import { loadProposals } from './proposals.mjs';
import { loadCitations, loadGroups } from './community.mjs';

const lc = (s) => String(s || '').toLowerCase();
const loginsIn = (names) => (names || []).map((n) => (String(n).match(/\(@([A-Za-z0-9-]+)\)$/) || [])[1]).filter(Boolean).map(lc);
const REPO_URL = 'https://github.com/openunification/open-unification';

export const DISTINCTIONS = [
  { id: 'first-accepted', name: 'Accepted contribution', test: (r) => r.awards.length > 0 },
  { id: 'formal', name: 'Formally verified result', test: (r) => r.awards.some((a) => a.tier === 1) },
  { id: 'problem-formulated', name: 'Research problem formulated', test: (r) => r.proposals.some((p) => p.status === 'accepted') },
  { id: 'replication', name: 'Independent replication', test: (r) => r.awards.some((a) => a.type === 'replication') },
  { id: 'counterexample', name: 'Counterexample', test: (r) => r.awards.some((a) => a.type === 'counterexample') },
  { id: 'subproblem-resolved', name: 'Open subproblem resolved', test: (r) => r.awards.some((a) => a.type === 'subproblem-solution') },
  { id: 'problem-resolved', name: 'Open problem resolved', test: (r) => r.awards.some((a) => a.type === 'open-problem-solution') },
  { id: 'review', name: 'Substantive scientific review', test: (r) => r.awards.some((a) => a.type === 'review') },
  { id: 'handoff', name: 'Research continuity', test: (r) => r.awards.some((a) => a.type === 'research-handoff') },
  { id: 'built-upon', name: 'Result built upon by others', test: (r) => r.impact.results_built_upon > 0 },
];

export function loadAll() {
  const problems = loadProblems().map((p) => p.rec);
  return {
    problems, byId: new Map(problems.map((p) => [p.id, p])), ledger: loadLedger(), submissions: new Map(loadSubmissions().map((s) => [s.dir, s.rec])),
    notebooks: loadNotebooks(), proposals: loadProposals(), profiles: new Map(loadProfiles().map(({ rec }) => [lc(rec.github), rec])),
    citations: loadCitations(), groups: loadGroups().map((g) => g.rec), maintainers: readJSON('governance/maintainers.json'), tax: readJSON('schema/taxonomy.json'),
  };
}

export function researcherRecords({ login, data = loadAll() } = {}) {
  const all = allResearchers(data);
  return all.get(lc(login)) || emptyRecord(login);
}

function emptyRecord(login) {
  return { login, contribution_score: 0, awards: [], proposals: [], notebook_entries: [], reviews: [], collaborators: [], roles: [], impact: { results_built_upon: 0, downstream_results: 0, internal_citations: 0, replications: 0, problems_enabled: 0, external_citations: 0, publications: 0, internal_total: 0, details: [] }, distinctions: [] };
}

export function allResearchers(data = loadAll()) {
  const { ledger, byId, submissions, notebooks, proposals, citations, maintainers, profiles } = data;
  const reversed = new Set(ledger.filter((e) => e.action === 'reversal').map((e) => e.reverses));
  const live = ledger.filter((e) => e.action === 'award' && !reversed.has(e.seq) && !e.demonstration);
  const people = new Map();
  const get = (login) => { const k = lc(login); if (!people.has(k)) people.set(k, { ...emptyRecord(login), impact: { ...emptyRecord().impact, details: [] } }); return people.get(k); };
  const credited = (e) => [...new Set([...e.recipients.map((r) => lc(r.github)), ...loginsIn(e.authors || e.contributors)])];

  // Contribution Score and accepted contributions (demonstrations listed but never scored).
  const board = computeLeaderboard(ledger, byId);
  for (const b of board) get(b.github).contribution_score = b.points;
  for (const e of ledger.filter((x) => x.action === 'award')) {
    const sub = submissions.get(e.submission);
    const shares = new Map(allocate(e.points, e.recipients).map((x) => [lc(x.github), x.points]));
    for (const k of credited(e)) {
      get(k).awards.push({
        seq: e.seq, date: e.date, problem: e.problem, problem_title: byId.get(e.problem)?.title || null, type: e.type, title: sub?.title || null,
        contribution_score: shares.get(k) || 0, authors: e.authors || e.contributors, ai_models: e.ai_models, tier: sub?.verification?.tier ?? null,
        artifact: `${REPO_URL}/tree/main/${e.submission}`, evidence: e.evidence, approved_by: e.approved_by, pr: e.pr, builds_on: e.builds_on || [],
        demonstration: Boolean(e.demonstration), reversed: reversed.has(e.seq),
      });
    }
  }
  for (const p of people.values()) p.awards_all = p.awards;
  for (const p of people.values()) p.awards = p.awards_all.filter((a) => !a.demonstration && !a.reversed);

  // Proposals and reviews.
  for (const { file, rec } of proposals) {
    for (const c of rec.attribution.contributors) if (c.github) get(c.github).proposals.push({ file, title: rec.title, status: rec.status, role: c.role, admitted_as: rec.review.admitted_as, kind: rec.kind });
    for (const h of rec.review.history) get(h.by).reviews.push({ file, action: h.action, date: h.date });
  }
  for (const nb of notebooks) for (const e of nb.entries) {
    const logins = new Set([lc(e.rec.submitter), ...e.rec.contributors.map((c) => lc(c.github)).filter(Boolean)]);
    for (const k of logins) get(k).notebook_entries.push({ path: e.path, problem: e.rec.problem, date: e.rec.date, summary: e.rec.summary });
  }
  // Collaborators: co-credited on awards, co-authors of notebook entries and proposals.
  const collab = new Map();
  const link = (ks) => { for (const a of ks) for (const b of ks) if (a !== b) { if (!collab.has(a)) collab.set(a, new Set()); collab.get(a).add(b); } };
  for (const e of live) link(credited(e));
  for (const nb of notebooks) for (const e of nb.entries) link([...new Set([lc(e.rec.submitter), ...e.rec.contributors.map((c) => lc(c.github)).filter(Boolean)])]);
  for (const { rec } of proposals) link([...new Set(rec.attribution.contributors.map((c) => lc(c.github)).filter(Boolean))]);

  // Research Impact: only recorded relationships.
  const owners = new Map(live.map((e) => [e.seq, credited(e)]));
  const bump = (logins, key, detail, exclude = []) => { for (const k of logins) if (!exclude.includes(k)) { get(k).impact[key] += 1; get(k).impact.details.push({ kind: key, ...detail }); } };
  const children = new Map();
  for (const e of live) for (const b of e.builds_on || []) {
    if (!owners.has(b)) continue;
    if (!children.has(b)) children.set(b, []);
    children.get(b).push(e.seq);
    bump(owners.get(b), e.type === 'replication' ? 'replications' : 'results_built_upon', { by: `ledger#${e.seq}`, of: `ledger#${b}` }, credited(e));
  }
  for (const [seq, ks] of owners) {
    const seen = new Set(); const stack = [...(children.get(seq) || [])];
    while (stack.length) { const s = stack.pop(); if (seen.has(s)) continue; seen.add(s); stack.push(...(children.get(s) || [])); }
    for (const k of ks) get(k).impact.downstream_results += [...seen].filter((s) => !owners.get(s).includes(k)).length;
  }
  // Internal citations: notebook entries and submissions by others that list your work in builds_on.
  const authorOfRef = (ref) => {
    if (ref.startsWith('ledger#')) return owners.get(Number(ref.slice(7))) || [];
    if (ref.startsWith('notebooks/')) { const e = notebooks.flatMap((n) => n.entries).find((x) => x.path === ref); return e ? [lc(e.rec.submitter)] : []; }
    if (ref.startsWith('submissions/')) { const s = submissions.get(ref); return s ? [lc(s.submitter)] : []; }
    return [];
  };
  for (const nb of notebooks) for (const e of nb.entries) for (const ref of e.rec.builds_on || []) bump(authorOfRef(ref), 'internal_citations', { by: e.path, of: ref }, [lc(e.rec.submitter)]);
  for (const [dir, s] of submissions) for (const ref of s.builds_on || []) bump(authorOfRef(ref), 'internal_citations', { by: dir, of: ref }, [lc(s.submitter)]);
  for (const p of data.problems) if (p.origin) bump(p.origin.contributors.map((c) => lc(c.github)).filter(Boolean), 'problems_enabled', { by: p.id, of: p.origin.proposal });
  for (const c of citations.external_citations || []) bump([...new Set(c.cites.flatMap(authorOfRef))], 'external_citations', { by: `doi:${c.doi}`, of: c.cites.join(', ') });
  for (const pub of citations.publications || []) bump(pub.authors_github.map(lc), 'publications', { by: pub.doi ? `doi:${pub.doi}` : pub.citation, of: pub.from.join(', ') });

  const roles = new Map();
  for (const m of maintainers.maintainers) roles.set(lc(m.github), [m.role]);
  for (const m of maintainers.scientific_reviewers || []) if (m.github) roles.set(lc(m.github), [...(roles.get(lc(m.github)) || []), 'Scientific reviewer']);
  for (const k of profiles.keys()) get(k);
  for (const k of roles.keys()) get(k);
  for (const [k, r] of people) {
    r.roles = roles.get(k) || [];
    r.collaborators = [...(collab.get(k) || [])].sort();
    const i = r.impact;
    i.internal_total = i.results_built_upon + i.internal_citations + i.replications + i.problems_enabled;
    r.distinctions = DISTINCTIONS.filter((d) => d.test(r)).map(({ id, name }) => ({ id, name }));
    r.problems_resolved = r.awards.filter((a) => ['open-problem-solution', 'subproblem-solution'].includes(a.type)).map((a) => a.problem);
    r.partial_results = r.awards.filter((a) => data.tax.partial_credit.types.includes(a.type));
    r.login = profiles.get(k)?.github || r.login;
  }
  return people;
}

const bibEsc = (s) => String(s ?? '').replace(/[{}\\]/g, '').replace(/[&%$#_]/g, (c) => `\\${c}`);
export function bibtex(r) {
  const out = [];
  for (const a of r.awards) {
    out.push(`@misc{ou-ledger-${a.seq},\n  author = {${bibEsc((a.authors || []).map((n) => n.replace(/\s*\(@[^)]+\)$/, '')).join(' and '))}},\n  title = {${bibEsc(a.title || `${a.type} on ${a.problem}`)}},\n  howpublished = {Open Unification record ${a.problem}, ledger entry ${a.seq}},\n  year = {${a.date.slice(0, 4)}},\n  url = {${a.artifact}},\n  note = {Accepted contribution (${a.type}). Verification: ${bibEsc(a.evidence)}. Not a peer-reviewed publication.}\n}`);
  }
  for (const p of r.proposals.filter((x) => x.status === 'accepted' && x.role === 'added-to-open-unification')) {
    out.push(`@misc{ou-${p.admitted_as},\n  author = {${bibEsc(r.login)}},\n  title = {${bibEsc(p.title)}},\n  howpublished = {Open Unification problem ${p.admitted_as} (community proposal)},\n  url = {${REPO_URL}/blob/main/${p.file}},\n  note = {Problem added to Open Unification; see the record for the original formulation in the literature.}\n}`);
  }
  return out.join('\n\n') + (out.length ? '\n' : '% no accepted contributions yet\n');
}
