// CLI commands for problem proposals, scientific review, decomposition, research sessions, registration and
// contribution export. Imported by tools/ou.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, readJSON, loadProblems, loadLedger } from './data.mjs';
import { loadProposals, derivedStatus, KIND_CLASSES } from './proposals.mjs';
import { buildIndex, problemDoc, proposalDoc, label } from './similarity.mjs';
import { nextMilestone } from './participation.mjs';
import { researcherRecords, bibtex } from './researchers.mjs';

const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const writeJ = (rel, v) => fs.writeFileSync(path.join(ROOT, rel), JSON.stringify(v, null, 2) + '\n');
const REF_ROLE = { 'original-formulation': 'original', 'open-status': 'status', background: 'background', 'prior-attempt': 'background', 'partial-result': 'partial-result' };

export function researchCommands({ flag, positional, die, today, postCommand, coordinationTotals }) {
  const relProposal = (p) => { const r = path.posix.normalize(path.relative(ROOT, path.resolve(p)).replaceAll('\\', '/')); if (!/^proposals\/[A-Za-z0-9-]+\.json$/.test(r)) die(`${p} is not a proposals/<login>-<slug>.json file`); return r; };
  const maintainerOk = (by) => { const m = readJSON('governance/maintainers.json'); const set = new Set([...m.maintainers, ...(m.scientific_reviewers || [])].map((x) => String(x.github || '').toLowerCase())); if (!set.has(String(by).toLowerCase())) die(`${by} is not a maintainer or scientific reviewer`); };
  const sessionCmd = () => {
    const [sub, ...rest] = positional;
    const id = rest.find((x) => /^OU-[A-Z]+-[0-9]{3}$/.test(x));
    const q = (k) => (flag(k) ? ` ${k}="${String(flag(k)).replaceAll('"', "'")}"` : '');
    switch (sub) {
      case 'start': return `/session start${id ? ` ${id}` : ''} type=${flag('type') || die('--type required (see governance/participation.json session_types)')}${q('note')}`;
      case 'pause': case 'resume': return `/session ${sub}`;
      case 'checkpoint': case 'end': return `/session ${sub}${q('note')}${flag('evidence') ? ` evidence=${flag('evidence')}` : ''}`;
      case 'log': return `/session log minutes=${Number(flag('minutes') || die('--minutes required'))} type=${flag('type') || die('--type required')}${id ? ` ${id}` : ''}${flag('date') ? ` date=${flag('date')}` : ''}${q('note')}`;
      default: return die('usage: ou session start|pause|resume|checkpoint|end|log|note|status ...');
    }
  };
  return {
    // ----- proposals -----
    async propose() {
      const [login, slug] = positional;
      if (!login || !slug || !LOGIN_RE.test(login) || !/^[a-z0-9-]+$/.test(slug)) die('usage: ou propose <github-login> <slug> [--kind K] [--parent OU-XX-NNN] [--category QG]');
      const kind = flag('kind', 'open-problem');
      if (!KIND_CLASSES[kind]) die(`--kind must be one of ${Object.keys(KIND_CLASSES).join(', ')}`);
      const id = `${login}-${slug}`;
      const rel = `proposals/${id}.json`;
      if (fs.existsSync(path.join(ROOT, rel))) die(`${rel} exists`);
      const parent = flag('parent') ? String(flag('parent')) : null;
      const parentRec = parent ? loadProblems().map((p) => p.rec).find((p) => p.id === parent) || die(`unknown problem ${parent}`) : null;
      fs.mkdirSync(path.join(ROOT, 'proposals'), { recursive: true });
      writeJ(rel, {
        id, status: 'draft', proposer: login, kind, title: 'TODO: precise title', category: flag('category') || parentRec?.category || 'TODO', classification: KIND_CLASSES[kind][0], parent,
        statement: { formal: 'TODO: precise mathematical statement, LaTeX in $...$', accessible: 'TODO: explanation for a scientifically literate reader (at least 40 characters)' },
        significance: 'TODO: why the question matters scientifically (at least 30 characters)',
        definitions: [], assumptions: [], resolution_criteria: 'TODO: what would count as a resolution (and as a counterexample)',
        prerequisite_knowledge: [], references: [], prior_attempts: [], related_problems: parent ? [parent] : [],
        dependencies: parent ? [{ target: parent, kind: 'subproblem-of', justification: 'TODO: mathematical justification of how this subproblem bears on the parent (at least 40 characters)' }] : [],
        verification: { tiers: [4], methodology: 'TODO: how a claimed resolution would be verified' },
        estimates: { difficulty: 5, difficulty_uncertainty: 'high', effort: 'unknown', effort_uncertainty: 'high' },
        attribution: { literature_origin: 'TODO: who first posed this question, with citation; or null and original_to_proposer: true', original_to_proposer: false, contributors: [{ name: login, github: login, role: 'added-to-open-unification', share: 1 }] },
        ai_models: [], review: { history: [], checklist: { precise: null, unresolved: null, literature_supports_status: null, not_duplicate: null, meaningful: null, coherent_assumptions: null, adequate_resolution_criteria: null, classification_correct: null, dependencies_accurate: null }, scientific_approval: null, admitted_as: null },
        license_agreement: true,
      });
      console.log(`created ${rel} (status: draft). Fill in every TODO, run \`node tools/ou.mjs proposal-check ${rel}\`, set "status": "submitted" when ready, and open a pull request.\nDraft PRs are welcome for collaborative refinement. Never attribute an existing conjecture to yourself.`);
    },
    async 'proposal-check'() {
      const rel = relProposal(positional[0] || die('usage: ou proposal-check <proposals/file.json>'));
      const rec = readJSON(rel);
      const todo = JSON.stringify(rec).includes('TODO');
      const problems = loadProblems().map((p) => p.rec);
      const idx = buildIndex([...problems.map(problemDoc), ...loadProposals().map((p) => proposalDoc(p.rec))]);
      console.log(`Automated similarity check for ${rel}. This only compares wording: it cannot decide mathematical equivalence, novelty or open status.`);
      for (const m of idx.query(rec.title, `${rec.statement.accessible} ${rec.statement.formal || ''}`, { k: 8, exclude: `proposal:${rec.id}` })) console.log(`  ${m.score.toFixed(3)}  ${label(m.score).padEnd(18)} ${m.id}  ${m.title}`);
      if (todo) console.log('\nThe proposal still contains TODO placeholders.');
      const { spawnSync } = await import('node:child_process');
      const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'validate.mjs')], { encoding: 'utf8' });
      const mine = `${r.stdout}${r.stderr}`.split('\n').filter((l) => l.includes(rel));
      console.log(mine.length ? `\nValidation messages:\n${mine.join('\n')}` : '\nNo validation messages for this proposal.');
      process.exit(mine.some((l) => l.startsWith('error')) ? 1 : 0);
    },
    async 'review-proposal'() {
      const rel = relProposal(positional[0] || die('usage: ou review-proposal <file> --by <reviewer> --action start-review|request-revision|request-literature-search|comment|decline|reopen --note TEXT [--check precise=true,...] [--approve "basis"]'));
      const by = flag('by') || die('--by required'); maintainerOk(by);
      const action = flag('action') || die('--action required');
      if (action === 'accept') die('use `ou admit` to accept a proposal; it records acceptance and creates the problem record together');
      const rec = readJSON(rel);
      if (rec.status === 'draft') die('the proposer has not submitted this proposal yet');
      rec.review.history.push({ date: today(), by, action, note: String(flag('note') || die('--note required')) });
      for (const kv of String(flag('check') || '').split(',').filter(Boolean)) {
        const [k, v] = kv.split('=');
        if (!(k in rec.review.checklist)) die(`unknown check ${k}; checks: ${Object.keys(rec.review.checklist).join(', ')}`);
        rec.review.checklist[k] = v === 'true' ? true : v === 'false' ? false : null;
      }
      if (flag('approve')) rec.review.scientific_approval = { by, date: today(), basis: String(flag('approve')) };
      rec.status = derivedStatus(rec) || rec.status;
      writeJ(rel, rec);
      console.log(`${rel}: ${action} recorded; status ${rec.status}`);
    },
    async admit() {
      const rel = relProposal(positional[0] || die('usage: ou admit <proposals/file.json> --by <maintainer> --note TEXT [--id OU-XX-NNN] [--points N] [--branch B-XX]'));
      const by = flag('by') || die('--by required'); maintainerOk(by);
      const rec = readJSON(rel);
      if (!['under-review', 'revision-requested'].includes(rec.status)) die(`proposal is ${rec.status}; it must be under review`);
      const tax = readJSON('schema/taxonomy.json');
      const problems = loadProblems().map((p) => p.rec);
      const retired = new Set(readJSON('governance/retired-ids.json').retired.map((r) => r.id));
      let id = flag('id') ? String(flag('id')) : null;
      if (!id) { for (let n = 1; n < 1000; n++) { const c = `OU-${rec.category}-${String(n).padStart(3, '0')}`; if (!retired.has(c) && !problems.some((p) => p.id === c)) { id = c; break; } } }
      if (problems.some((p) => p.id === id)) die(`${id} exists`);
      const near = problems.filter((p) => [rec.parent, ...rec.related_problems, ...rec.dependencies.map((d) => d.target)].includes(p.id));
      const branches = flag('branch') ? [String(flag('branch'))] : [...new Set(near.flatMap((p) => p.branches))].slice(0, 3);
      if (!branches.length) die('no research branch can be inferred; pass --branch B-XX');
      const [lo, hi] = tax.classifications[rec.classification].points;
      const value = flag('points') ? Number(flag('points')) : Math.round(lo + ((hi - lo) * (rec.estimates.difficulty - 1)) / 9);
      const state = ['C', 'E'].includes(rec.classification) ? 'established-result' : rec.classification === 'F' ? 'speculative' : 'open';
      const contributors = rec.attribution.contributors.map((c) => ({ name: c.name, ...(c.github ? { github: c.github } : {}), role: c.role }));
      const problem = {
        id, title: rec.title, category: rec.category, classification: rec.classification,
        statement: { informal: rec.statement.accessible, formal: rec.statement.formal },
        definitions: rec.definitions, assumptions: rec.assumptions, physical_interpretation: rec.significance,
        references: rec.references.map((r) => ({ citation: r.citation, ...(r.arxiv ? { arxiv: r.arxiv } : {}), ...(r.doi ? { doi: r.doi } : {}), ...(r.url ? { url: r.url } : {}), role: REF_ROLE[r.role] })),
        status: { state, summary: `Admitted from community proposal ${rel} after review. ${rec.attribution.literature_origin ? `Originally formulated by ${rec.attribution.literature_origin}.` : 'First formulated on Open Unification.'}` },
        literature_verified: null, partial_results: [], known_limitations: rec.prior_attempts, difficulty: rec.estimates.difficulty,
        verification: { tiers: rec.verification.tiers, requirements: rec.verification.methodology }, tools: [],
        prerequisites: rec.dependencies.filter((d) => d.kind === 'requires').map((d) => d.target), related: [...new Set(rec.related_problems)].filter((x) => x !== rec.parent || true),
        branches, unification_relevance: rec.significance,
        points: { value, rationale: `Class ${rec.classification} range ${lo}-${hi}, scaled by the proposal's difficulty estimate (${rec.estimates.difficulty}/10, uncertainty ${rec.estimates.difficulty_uncertainty}); set at admission by ${by}.` },
        formalization: { status: 'none', lean_decl: null }, review_status: 'candidate',
        history: [{ date: today(), actor: by, change: `Admitted from community proposal ${rel} (proposed by @${rec.proposer}).` }],
        resolution_criteria: rec.resolution_criteria,
        origin: { proposal: rel, literature_origin: rec.attribution.literature_origin, added_by: rec.proposer, contributors, admitted: today(), scientific_approval: rec.review.scientific_approval },
        relations: rec.dependencies.filter((d) => d.kind !== 'requires').map((d) => ({ target: d.target, kind: d.kind, justification: d.justification, status: 'proposed', proposed_by: rec.proposer, date: today() })),
      };
      fs.mkdirSync(path.join(ROOT, 'problems', rec.category), { recursive: true });
      writeJ(`problems/${rec.category}/${id}.json`, problem);
      rec.review.history.push({ date: today(), by, action: 'accept', note: String(flag('note') || die('--note required: the basis for acceptance')) });
      rec.review.admitted_as = id;
      rec.status = 'accepted';
      writeJ(rel, rec);
      console.log(`admitted ${rel} as ${id} (candidate record, ${value} points). Commit both files through a reviewed PR.\nTo credit the proposal: node tools/ou.mjs accept ${rel} --points suggest --by <another maintainer>`);
    },
    async decompose() {
      const [parent, login, slug] = positional;
      if (!parent || !login || !slug) die('usage: ou decompose <parent OU-XX-NNN> <github-login> <slug>');
      positional.splice(0, positional.length, login, slug);
      const self = researchCommands({ flag: (k, d) => (k === 'kind' ? 'subproblem' : k === 'parent' ? parent : flag(k, d)), positional, die, today, postCommand, coordinationTotals });
      await self.propose();
    },
    async relate() {
      const [from, to] = positional;
      if (!from || !to) die('usage: ou relate <OU-from> <OU-target> --kind K --justification TEXT --by <login>');
      const rec = loadProblems().find((p) => p.rec.id === from) || die(`unknown problem ${from}`);
      rec.rec.relations = [...(rec.rec.relations || []), { target: to, kind: flag('kind') || die('--kind required'), justification: String(flag('justification') || die('--justification required')), status: 'proposed', proposed_by: flag('by') || die('--by required'), date: today() }];
      writeJ(rec.file, rec.rec);
      console.log(`${from}: proposed relation ${flag('kind')} -> ${to}. A maintainer or scientific reviewer validates it with: ou validate-relation ${from} ${rec.rec.relations.length - 1} --by <reviewer>`);
    },
    async 'validate-relation'() {
      const [from, idx] = positional;
      const by = flag('by') || die('--by required'); maintainerOk(by);
      const rec = loadProblems().find((p) => p.rec.id === from) || die(`unknown problem ${from}`);
      const r = rec.rec.relations?.[Number(idx)] || die(`no relation ${idx}`);
      Object.assign(r, { status: 'validated', validated_by: by, validated_on: today() });
      rec.rec.history.push({ date: today(), actor: by, change: `Validated relation: ${r.kind} ${r.target}.` });
      writeJ(rec.file, rec.rec);
      console.log(`validated ${from} ${r.kind} ${r.target}`);
    },
    // ----- research sessions and registration (posted as comments with your own gh login) -----
    async session() {
      if (positional[0] === 'note') {
        // Private notes stay on your computer. They are never uploaded.
        const dir = path.join(os.homedir(), '.open-unification', 'notes');
        fs.mkdirSync(dir, { recursive: true });
        const f = path.join(dir, `${today()}.md`);
        fs.appendFileSync(f, `- ${new Date().toISOString()} ${positional.slice(1).join(' ')}\n`);
        return console.log(`noted privately in ${f}`);
      }
      if (positional[0] === 'status') {
        const login = positional[1] || die('usage: ou session status <login>');
        const t = await coordinationTotals();
        const u = t.users?.[login.toLowerCase()];
        if (!u) return console.log(`no recorded participation for @${login}`);
        const m = nextMilestone(u.rp.total, t.milestones || []);
        console.log(`@${u.login}: ${u.rp.total} Research Points (recorded ${u.rp.recorded}, substantiated ${u.rp.substantiated}, self-reported ${u.rp.self_reported}, referral ${u.rp.referral}, recognition ${u.rp.recognition})`);
        console.log(`research time: ${Math.round((u.minutes.recorded + u.minutes.substantiated + u.minutes.self_reported) / 6) / 10} h; unattended computation: ${Math.round(u.minutes.unattended / 6) / 10} h (no RP)`);
        console.log(m.next ? `next participation milestone: ${m.next} RP (${Math.round(m.progress * 100)}%)` : 'all participation milestones reached');
        if (u.active) console.log(`active session${u.active.problem ? ` on ${u.active.problem}` : ''} (${u.active.type}) since ${u.active.started_at}: ${u.active.credited_minutes} credited min as of ${t.as_of}${u.active.paused ? ' (paused)' : `; checkpoint due by ${u.active.confirm_by}`}`);
        return;
      }
      postCommand(sessionCmd(), 'research-sessions');
    },
    async compute() {
      const sub = positional[0];
      if (!['start', 'end'].includes(sub)) die('usage: ou compute start [OU-XX-NNN] [--note TEXT] | ou compute end');
      const id = positional.find((x) => /^OU-[A-Z]+-[0-9]{3}$/.test(x));
      postCommand(`/compute ${sub}${id ? ` ${id}` : ''}${flag('note') ? ` note="${String(flag('note')).replaceAll('"', "'")}"` : ''}`, 'research-sessions');
    },
    async register() {
      const ref = flag('ref');
      if (ref && !LOGIN_RE.test(String(ref).replace(/^@/, ''))) die('--ref must be a GitHub login');
      postCommand(`/register${ref ? ` ref=${String(ref).replace(/^@/, '')}` : ''}`, 'research-sessions');
    },
    async 'referral-link'() {
      const login = positional[0] || die('usage: ou referral-link <your-login>');
      console.log(`https://openunification.github.io/open-unification/join/?ref=${encodeURIComponent(login)}\nShare it personally. Do not send unsolicited bulk invitations; referral RP are capped and have no monetary value.`);
    },
    // ----- exportable contribution record -----
    async export() {
      const login = positional[0] || die('usage: ou export <login> [--bibtex]');
      const rec = researcherRecords({ login });
      if (flag('bibtex')) return console.log(bibtex(rec));
      console.log(JSON.stringify(rec, null, 2));
    },
  };
}
