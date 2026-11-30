// Research groups (groups/<slug>.json) and maintainer-verified external citations and publications
// (governance/citations.json): loading and validation.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJSON } from './data.mjs';
import { validate } from './schema.mjs';

const ACTIVE = /<\s*(script|iframe|object|embed|style)\b|javascript:/i;
const LOGIN = { type: 'string', pattern: '^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$' };
export const GROUP_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['slug', 'name', 'description', 'coordinators', 'focus_categories', 'created'],
  properties: {
    slug: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{1,60}$' }, name: { type: 'string', minLength: 3, maxLength: 120 },
    description: { type: 'string', minLength: 20, maxLength: 2000 }, coordinators: { type: 'array', minItems: 1, maxItems: 10, items: LOGIN },
    focus_categories: { type: 'array', maxItems: 21, items: { type: 'string', pattern: '^[A-Z]+$' } }, problems: { type: 'array', maxItems: 200, items: { type: 'string', pattern: '^OU-[A-Z]+-[0-9]{3}$' } },
    website: { type: 'string', pattern: '^https://[^\\s<>"]{3,300}$' }, created: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
  },
};
const REF = { type: 'string', pattern: '^(ledger#[0-9]+|submissions/OU-[A-Z]+-[0-9]{3}/[A-Za-z0-9-]+|proposals/[A-Za-z0-9-]+\\.json)$' };
const VERIFIED = { verified_by: { type: 'string' }, verified_on: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' }, method: { type: 'string', minLength: 10, maxLength: 500 } };
export const CITATIONS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['external_citations', 'publications'],
  properties: {
    $comment: { type: 'string' },
    external_citations: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['citing_work', 'doi', 'cites', 'verified_by', 'verified_on', 'method'], properties: { citing_work: { type: 'string', maxLength: 400 }, doi: { type: 'string', pattern: '^10\\.[0-9]{4,9}/\\S+$' }, cites: { type: 'array', minItems: 1, items: REF }, ...VERIFIED } } },
    publications: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['citation', 'from', 'authors_github', 'verified_by', 'verified_on', 'method'], properties: { citation: { type: 'string', maxLength: 400 }, doi: { type: 'string', pattern: '^10\\.[0-9]{4,9}/\\S+$' }, arxiv: { type: 'string' }, from: { type: 'array', minItems: 1, items: REF }, authors_github: { type: 'array', items: LOGIN }, ...VERIFIED } } },
  },
};

export function loadGroups() {
  const dir = path.join(ROOT, 'groups');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ file: `groups/${f}`, rec: readJSON(`groups/${f}`) }));
}
export function loadCitations() {
  const f = 'governance/citations.json';
  return fs.existsSync(path.join(ROOT, f)) ? readJSON(f) : { external_citations: [], publications: [] };
}

export function validateCommunity({ profiles, maintainers, err, ledger }) {
  const groups = loadGroups();
  const slugs = new Set();
  for (const { file, rec } of groups) {
    for (const e of validate(GROUP_SCHEMA, rec)) err(`${file}: ${e}`);
    if (rec.slug && path.basename(file, '.json') !== rec.slug) err(`${file}: file name must be <slug>.json`);
    if (ACTIVE.test(JSON.stringify(rec))) err(`${file}: contains disallowed markup`);
    slugs.add(rec.slug);
  }
  for (const { file, rec } of profiles) for (const g of rec.groups || []) if (!slugs.has(g)) err(`${file}: unknown research group ${g}`);
  const maint = new Set(maintainers.maintainers.map((m) => m.github.toLowerCase()));
  const cit = loadCitations();
  for (const e of validate(CITATIONS_SCHEMA, cit)) err(`governance/citations.json: ${e}`);
  const refOk = (r) => (r.startsWith('ledger#') ? Number(r.slice(7)) >= 1 && Number(r.slice(7)) <= ledger.length : fs.existsSync(path.join(ROOT, r)));
  for (const c of [...(cit.external_citations || []), ...(cit.publications || [])]) {
    if (!maint.has(String(c.verified_by).toLowerCase())) err(`governance/citations.json: ${c.doi || c.citation}: verified_by must be a maintainer`);
    for (const r of [...(c.cites || []), ...(c.from || [])]) if (!refOk(r)) err(`governance/citations.json: reference ${r} does not exist`);
  }
  return { groups, citations: cit };
}
