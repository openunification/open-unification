// Preliminary duplicate / related-problem detection for proposals. IDF-weighted cosine similarity over word stems of
// titles and statements. This is an aid for reviewers only: it is NOT an assessment of mathematical equivalence,
// novelty or open status, and every result is labelled that way wherever it is shown.
const STOP = new Set('a an and are as at be by for from has have in into is it its of on or that the this to was were which with whether we our can not no any all does do there their these those such than then via under over between both each more most other some'.split(' '));

export function tokens(text) {
  return String(text || '').toLowerCase().replace(/\$[^$]*\$/g, ' ').replace(/[^a-z0-9]+/g, ' ').split(' ')
    .filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ies|es|s|ing|ed)$/, (m) => (m === 'ies' ? 'y' : '')));
}

export function buildIndex(docs) {
  // docs: [{id, title, text}]
  const df = new Map();
  const toks = docs.map((d) => { const t = [...tokens(d.title), ...tokens(d.title), ...tokens(d.text)]; for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1); return t; });
  const N = docs.length || 1;
  const idf = (w) => Math.log(1 + N / (df.get(w) || 1));
  const vec = (t) => { const v = new Map(); for (const w of t) v.set(w, (v.get(w) || 0) + idf(w)); let n = 0; for (const x of v.values()) n += x * x; return { v, n: Math.sqrt(n) || 1 }; };
  const vecs = toks.map(vec);
  return {
    query(title, text, { k = 5, exclude = null } = {}) {
      const q = vec([...tokens(title), ...tokens(title), ...tokens(text)]);
      const out = [];
      docs.forEach((d, i) => {
        if (d.id === exclude) return;
        let dot = 0;
        for (const [w, x] of q.v) { const y = vecs[i].v.get(w); if (y) dot += x * y; }
        out.push({ id: d.id, title: d.title, score: Math.round((dot / (q.n * vecs[i].n)) * 1000) / 1000 });
      });
      return out.sort((a, b) => b.score - a.score).slice(0, k);
    },
  };
}

export const THRESHOLDS = { possible_duplicate: 0.55, related: 0.3 };
export const label = (score) => (score >= THRESHOLDS.possible_duplicate ? 'possible duplicate' : score >= THRESHOLDS.related ? 'related' : 'weakly related');
export const problemDoc = (p) => ({ id: p.id, title: p.title, text: `${p.statement.informal} ${p.statement.formal || ''}` });
export const proposalDoc = (p) => ({ id: `proposal:${p.id}`, title: p.title, text: `${p.statement.accessible} ${p.statement.formal || ''}` });
