// Research-problem proposals (proposals/<login>-<slug>.json): loading, review-state rules and validation.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJSON } from './data.mjs';
import { validate } from './schema.mjs';
import { buildIndex, problemDoc, proposalDoc, label } from './similarity.mjs';

export const KIND_CLASSES = {
  'open-problem': ['A', 'B'], 'subproblem': ['B', 'C', 'D'], 'conjecture': ['A', 'B', 'F'], 'formalization-task': ['C'],
  'computational-investigation': ['D'], 'reproducibility-investigation': ['D', 'E'], 'benchmark': ['E'], 'verification-request': ['C', 'D', 'E'],
  'speculative-question': ['F'],
};
const DECISIVE = { 'start-review': 'under-review', 'request-revision': 'revision-requested', 'request-literature-search': 'revision-requested', accept: 'accepted', decline: 'declined', reopen: 'under-review' };
export const STRONG_RELATIONS = ['subproblem-of', 'necessary-condition-for', 'sufficient-condition-for', 'lemma-for'];
const ACTIVE = /<\s*(script|iframe|object|embed|style)\b|javascript:/i;

export function loadProposals() {
  const dir = path.join(ROOT, 'proposals');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ file: `proposals/${f}`, rec: readJSON(`proposals/${f}`) }));
}

// The status a proposal must have, given its review history (null: proposer-controlled draft/submitted).
export function derivedStatus(rec) {
  let st = null;
  for (const h of rec.review?.history || []) if (DECISIVE[h.action]) st = DECISIVE[h.action];
  return st;
}

export function reviewerSet(maintainers) {
  return new Set([...maintainers.maintainers, ...(maintainers.scientific_reviewers || [])].map((m) => String(m.github || '').toLowerCase()).filter(Boolean));
}

export function validateProposals({ tax, byId, maintainers, err, warn }) {
  const schema = readJSON('schema/proposal.schema.json');
  const reviewers = reviewerSet(maintainers);
  const proposals = loadProposals();
  const dir = path.join(ROOT, 'proposals');
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (!f.endsWith('.json') && f !== 'README.md') err(`proposals/${f}: only <login>-<slug>.json files are allowed`);
  const index = buildIndex([...[...byId.values()].map(({ rec }) => problemDoc(rec)), ...proposals.map(({ rec }) => proposalDoc(rec))]);
  const admitted = new Map();
  for (const { file, rec } of proposals) {
    for (const e of validate(schema, rec)) err(`${file}: ${e}`);
    if (!rec.id || !rec.proposer) continue;
    if (path.basename(file, '.json') !== rec.id) err(`${file}: id must equal the file name (${path.basename(file, '.json')})`);
    if (!rec.id.toLowerCase().startsWith(`${rec.proposer.toLowerCase()}-`)) err(`${file}: file name must start with the proposer's login (${rec.proposer}-)`);
    if (rec.category && !tax.categories[rec.category]) err(`${file}: unknown category ${rec.category}`);
    if (KIND_CLASSES[rec.kind] && !KIND_CLASSES[rec.kind].includes(rec.classification)) err(`${file}: a ${rec.kind} must have classification ${KIND_CLASSES[rec.kind].join(' or ')}`);
    if (rec.kind === 'subproblem' && !rec.parent) err(`${file}: a subproblem needs "parent"`);
    if (rec.parent && !byId.has(rec.parent)) err(`${file}: parent ${rec.parent} does not exist`);
    if (rec.kind !== 'speculative-question' && !rec.statement?.formal) err(`${file}: a precise formal statement is required (only speculative questions may omit it)`);
    for (const r of rec.references || []) if (!r.arxiv && !r.doi && !r.url) err(`${file}: reference "${String(r.citation).slice(0, 40)}..." needs arxiv, doi or url`);
    for (const id of rec.related_problems || []) if (!byId.has(id)) err(`${file}: related problem ${id} does not exist`);
    for (const d of rec.dependencies || []) {
      if (!byId.has(d.target)) err(`${file}: dependency target ${d.target} does not exist`);
      if (STRONG_RELATIONS.includes(d.kind) && d.justification.length < 40) err(`${file}: a "${d.kind}" dependency needs a mathematical justification (at least 40 characters)`);
    }
    // Attribution: never credit the uploader with an existing question.
    const a = rec.attribution || {};
    const lit = (rec.references || []).filter((r) => r.role === 'original-formulation');
    if (a.original_to_proposer === false) {
      if (!a.literature_origin) err(`${file}: attribution.literature_origin is required unless the question is first formulated here`);
      if (!lit.length && rec.kind !== 'verification-request') err(`${file}: cite the original formulation (a reference with role "original-formulation")`);
      if ((a.contributors || []).some((c) => c.role === 'original-formulation')) err(`${file}: do not list a contributor as "original-formulation" for a question formulated in the literature`);
    }
    if (a.original_to_proposer === true && a.literature_origin) err(`${file}: original_to_proposer is true but a literature origin is given`);
    if (!(a.contributors || []).some((c) => String(c.github || '').toLowerCase() === rec.proposer.toLowerCase() && c.role === 'added-to-open-unification')) err(`${file}: attribution.contributors must include the proposer with role "added-to-open-unification"`);
    if (['A', 'B'].includes(rec.classification) && rec.kind !== 'speculative-question' && !(rec.references || []).some((r) => r.role === 'open-status')) err(`${file}: an open problem needs a reference supporting its open status (role "open-status")`);
    // Review workflow.
    const derived = derivedStatus(rec);
    if (derived === null && !['draft', 'submitted'].includes(rec.status)) err(`${file}: status "${rec.status}" can only be set through the review history`);
    if (derived !== null && rec.status !== derived) err(`${file}: status must be "${derived}" (from the review history)`);
    for (const h of rec.review?.history || []) {
      if (!reviewers.has(String(h.by).toLowerCase())) err(`${file}: review action by ${h.by}, who is not a maintainer or scientific reviewer`);
      if (['accept', 'decline'].includes(h.action) && String(h.by).toLowerCase() === rec.proposer.toLowerCase()) err(`${file}: a proposer cannot decide their own proposal`);
    }
    const authors = new Set([rec.proposer, ...(a.contributors || []).map((c) => c.github).filter(Boolean)].map((x) => x.toLowerCase()));
    if (rec.status === 'accepted') {
      const unchecked = Object.entries(rec.review.checklist).filter(([, v]) => v !== true).map(([k]) => k);
      if (unchecked.length) err(`${file}: accepted proposals need every review check confirmed (${unchecked.join(', ')})`);
      if (['A', 'B'].includes(rec.classification) && !rec.review.scientific_approval) err(`${file}: an open problem needs explicit scientific approval before acceptance`);
      if (!rec.review.admitted_as) err(`${file}: accepted proposals must be admitted (tools/ou.mjs admit)`);
      else if (!byId.has(rec.review.admitted_as)) err(`${file}: admitted_as ${rec.review.admitted_as} does not exist`);
      else admitted.set(rec.review.admitted_as, file);
    } else if (rec.review?.admitted_as) err(`${file}: only accepted proposals can be admitted`);
    const ap = rec.review?.scientific_approval;
    if (ap) {
      if (!reviewers.has(String(ap.by).toLowerCase())) err(`${file}: scientific approval by ${ap.by}, who is not a maintainer or scientific reviewer`);
      if (authors.has(String(ap.by).toLowerCase())) err(`${file}: scientific approval must come from someone who did not author the proposal`);
    }
    if (ACTIVE.test(JSON.stringify(rec))) err(`${file}: contains disallowed markup`);
    // Automated preliminary similarity check: an aid for reviewers, never a decision.
    if (!['accepted', 'declined'].includes(rec.status)) {
      for (const m of index.query(rec.title, `${rec.statement?.accessible} ${rec.statement?.formal || ''}`, { k: 3, exclude: `proposal:${rec.id}` })) {
        if (label(m.score) === 'possible duplicate') warn(`${file}: automated check: ${m.id} "${m.title}" is textually similar (score ${m.score}); a reviewer must decide whether it is the same problem`);
      }
    }
  }
  return { proposals, admitted, index };
}

// Problem-record extensions: origin attribution and decomposition relations.
export function validateProblemExtensions({ byId, maintainers, admitted, err }) {
  const reviewers = reviewerSet(maintainers);
  for (const [id, { file, rec }] of byId) {
    for (const r of rec.relations || []) {
      if (r.target === id) err(`${file}: relation to itself`);
      else if (!byId.has(r.target)) err(`${file}: relation target ${r.target} does not exist`);
      if (STRONG_RELATIONS.includes(r.kind) && (r.justification || '').length < 40) err(`${file}: "${r.kind}" needs a mathematical justification (at least 40 characters)`);
      if (r.status === 'validated' && !(r.validated_by && reviewers.has(String(r.validated_by).toLowerCase()))) err(`${file}: validated relations need validated_by naming a maintainer or scientific reviewer`);
      if (r.status === 'validated' && String(r.validated_by).toLowerCase() === String(r.proposed_by).toLowerCase()) err(`${file}: a relation must be validated by someone other than its proposer`);
    }
    if (rec.origin?.proposal) {
      if (admitted.get(id) !== rec.origin.proposal) err(`${file}: origin.proposal ${rec.origin.proposal} is not an accepted proposal admitted as ${id}`);
    }
  }
}
