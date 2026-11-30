// Research notebooks (notebooks/<ID>/) and contributor profiles (contributors/<login>.json): loading and validation.
// Notebook text is untrusted data written by contributors. Nothing here executes it; tools print it fenced and the
// site renders it escaped.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJSON } from './data.mjs';
import { validate } from './schema.mjs';

export const ENTRY_RE = /^([0-9]{4}-[0-9]{2}-[0-9]{2})-([A-Za-z0-9-]+)\.json$/;
const ATTACH_EXT = /\.(lean|py|md|txt|csv|json|tex|ipynb|sage|m|wl|jl|gp|dat|svg|png)$/i;
const MAX_ATTACH = 1_000_000;
const ACTIVE = /<\s*(script|iframe|object|embed|style)\b|javascript:/i;

export function loadNotebooks() {
  const base = path.join(ROOT, 'notebooks');
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => loadNotebook(d.name)).sort((a, b) => a.problem.localeCompare(b.problem));
}

export function loadNotebook(problem) {
  const dir = path.join(ROOT, 'notebooks', problem);
  const rel = `notebooks/${problem}`;
  const stateFile = path.join(dir, 'state.json');
  const entriesDir = path.join(dir, 'entries');
  const files = fs.existsSync(entriesDir) ? fs.readdirSync(entriesDir).filter((f) => f.endsWith('.json')).sort() : [];
  return {
    problem, dir: rel,
    state: fs.existsSync(stateFile) ? readJSON(`${rel}/state.json`) : null,
    entries: files.map((file) => ({ file, path: `${rel}/entries/${file}`, rec: readJSON(`${rel}/entries/${file}`) })),
    otherFiles: fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => !['state.json', 'entries'].includes(f)) : [],
  };
}

export function validateNotebooks(problemIds, err) {
  const entrySchema = readJSON('schema/handoff.schema.json');
  const stateSchema = readJSON('schema/notebook-state.schema.json');
  const allEntries = new Set();
  const notebooks = loadNotebooks();
  for (const nb of notebooks) for (const e of nb.entries) allEntries.add(e.path);
  for (const nb of notebooks) {
    const { problem, dir } = nb;
    if (!problemIds.has(problem)) err(`${dir}: unknown problem ${problem}`);
    for (const f of nb.otherFiles) err(`${dir}/${f}: notebooks contain only state.json and entries/`);
    if (nb.entries.length && !nb.state) err(`${dir}: state.json (current research-state summary) is required`);
    const entriesDir = path.join(ROOT, dir, 'entries');
    const stems = new Set(nb.entries.map((e) => e.file.replace(/\.json$/, '')));
    if (fs.existsSync(entriesDir)) {
      for (const f of fs.readdirSync(entriesDir)) {
        if (f.endsWith('.json')) continue;
        if (!stems.has(f) || !fs.statSync(path.join(entriesDir, f)).isDirectory()) err(`${dir}/entries/${f}: only <entry>.json files and their attachment directories are allowed`);
      }
    }
    for (const { file, path: p, rec } of nb.entries) {
      for (const e of validate(entrySchema, rec)) err(`${p}: ${e}`);
      const m = file.match(ENTRY_RE);
      if (!m) { err(`${p}: file name must be <YYYY-MM-DD>-<login>-<slug>.json`); continue; }
      if (rec.problem !== problem) err(`${p}: problem ${rec.problem} does not match notebook ${problem}`);
      if (rec.date !== m[1]) err(`${p}: date ${rec.date} does not match file name`);
      if (rec.submitter && !m[2].toLowerCase().startsWith(`${rec.submitter.toLowerCase()}-`)) err(`${p}: file name must be <date>-${rec.submitter}-<slug>.json`);
      for (const a of rec.approaches || []) if (['failed', 'abandoned'].includes(a.outcome) && !(a.reason && a.reason.length >= 10)) err(`${p}: approach "${a.name}" is ${a.outcome}; record the reason so others do not repeat it`);
      if (ACTIVE.test(JSON.stringify(rec))) err(`${p}: contains disallowed markup`);
      if (JSON.stringify(rec).includes('TODO:')) err(`${p}: still contains TODO: placeholders from the template`);
      for (const r of rec.references || []) if (!r.arxiv && !r.doi && !r.url) err(`${p}: reference "${String(r.citation).slice(0, 40)}..." needs arxiv, doi or url`);
      const stem = file.replace(/\.json$/, '');
      const attach = [...(rec.artifacts || []), ...(rec.experiments || []).map((x) => x.code).filter(Boolean), ...(rec.intermediate_results || []).map((x) => x.artifact).filter(Boolean)];
      for (const a of new Set(attach)) {
        if (a.split('/').some((s) => s === '..' || s === '.')) { err(`${p}: attachment path ${a} is not allowed`); continue; }
        const f = path.join(entriesDir, stem, a);
        if (!fs.existsSync(f)) err(`${p}: attachment ${a} missing (expected at ${dir}/entries/${stem}/${a})`);
      }
      const adir = path.join(entriesDir, stem);
      if (fs.existsSync(adir)) {
        for (const f of walkFiles(adir)) {
          const relf = path.relative(adir, f).replaceAll('\\', '/');
          if (!ATTACH_EXT.test(f)) err(`${p}: attachment ${relf} has a disallowed file type`);
          if (fs.statSync(f).size > MAX_ATTACH) err(`${p}: attachment ${relf} exceeds ${MAX_ATTACH} bytes`);
          if (/\.(md|txt|tex|json|svg)$/i.test(f) && ACTIVE.test(fs.readFileSync(f, 'utf8'))) err(`${p}: attachment ${relf} contains disallowed markup`);
        }
      }
      for (const b of rec.builds_on || []) if (b.startsWith('notebooks/') && !allEntries.has(b)) err(`${p}: builds_on ${b} does not exist`);
    }
    if (nb.state) {
      const p = `${dir}/state.json`;
      for (const e of validate(stateSchema, nb.state)) err(`${p}: ${e}`);
      if (nb.state.problem !== problem) err(`${p}: problem must be ${problem}`);
      const listed = JSON.stringify(nb.state.entries || []);
      const actual = JSON.stringify(nb.entries.map((e) => e.file));
      if (listed !== actual) err(`${p}: entries must list every file in entries/, oldest first (expected ${actual})`);
      if (ACTIVE.test(JSON.stringify(nb.state))) err(`${p}: contains disallowed markup`);
      if (JSON.stringify(nb.state).includes('TODO:')) err(`${p}: still contains TODO: placeholders from the template`);
    }
  }
  return notebooks;
}

function walkFiles(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkFiles(path.join(d, e.name)) : [path.join(d, e.name)]));
}

// ---------- contributor profiles ----------
export function orcidChecksumOk(orcid) {
  const digits = orcid.replaceAll('-', '');
  let total = 0;
  for (const c of digits.slice(0, 15)) total = (total + Number(c)) * 2;
  const r = (12 - (total % 11)) % 11;
  return (r === 10 ? 'X' : String(r)) === digits[15];
}

export function loadProfiles() {
  const dir = path.join(ROOT, 'contributors');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ file: `contributors/${f}`, rec: readJSON(`contributors/${f}`) }));
}

export function validateProfiles(err) {
  const schema = readJSON('schema/contributor.schema.json');
  const profiles = loadProfiles();
  const dir = path.join(ROOT, 'contributors');
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (!f.endsWith('.json') && f !== 'README.md') err(`contributors/${f}: only <login>.json profiles are allowed`);
  for (const { file, rec } of profiles) {
    for (const e of validate(schema, rec)) err(`${file}: ${e}`);
    if (rec.github && path.basename(file, '.json') !== rec.github.toLowerCase()) err(`${file}: file name must be the lowercase login (${String(rec.github).toLowerCase()}.json)`);
    if (rec.orcid && /^[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X]$/.test(rec.orcid) && !orcidChecksumOk(rec.orcid)) err(`${file}: ORCID ${rec.orcid} fails its checksum`);
    if (ACTIVE.test(JSON.stringify(rec))) err(`${file}: contains disallowed markup`);
  }
  return profiles;
}

// ---------- reservation policy ----------
export function validateReservationPolicy(tax, err) {
  const f = 'governance/reservations.json';
  if (!fs.existsSync(path.join(ROOT, f))) return;
  const p = readJSON(f);
  for (const c of Object.keys(tax.classifications)) {
    const r = p.by_class?.[c];
    if (!r) { err(`${f}: missing by_class.${c}`); continue; }
    if (!(Number.isInteger(r.default_hours) && r.default_hours >= 1 && r.default_hours <= r.max_hours)) err(`${f}: ${c}: need 1 <= default_hours <= max_hours`);
    if (!(Number.isInteger(r.slots) && r.slots >= 1 && r.slots <= 10)) err(`${f}: ${c}: slots must be 1..10`);
  }
  for (const k of ['max_active_per_user', 'max_new_per_user_per_7_days', 'max_renewals', 'max_collaborators', 'cooldown_hours_after_abandon', 'max_commands_per_comment']) {
    if (!(Number.isInteger(p[k]) && p[k] >= 0)) err(`${f}: ${k} must be a non-negative integer`);
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(p.branch || '') || p.branch === 'main') err(`${f}: branch must be a dedicated branch name`);
}
