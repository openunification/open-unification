// Client-side copy of tools/lib/similarity.mjs (kept identical in behaviour; tests compare the two).
// Advisory only: compares wording, never decides mathematical equivalence, novelty or open status.
window.OUSimilarity = (function () {
  const STOP = new Set('a an and are as at be by for from has have in into is it its of on or that the this to was were which with whether we our can not no any all does do there their these those such than then via under over between both each more most other some'.split(' '));
  function tokens(text) {
    return String(text || '').toLowerCase().replace(/\$[^$]*\$/g, ' ').replace(/[^a-z0-9]+/g, ' ').split(' ')
      .filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ies|es|s|ing|ed)$/, (m) => (m === 'ies' ? 'y' : '')));
  }
  function buildIndex(docs) {
    const df = new Map();
    const toks = docs.map((d) => { const t = [...tokens(d.title), ...tokens(d.title), ...tokens(d.text)]; for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1); return t; });
    const N = docs.length || 1;
    const idf = (w) => Math.log(1 + N / (df.get(w) || 1));
    const vec = (t) => { const v = new Map(); for (const w of t) v.set(w, (v.get(w) || 0) + idf(w)); let n = 0; for (const x of v.values()) n += x * x; return { v, n: Math.sqrt(n) || 1 }; };
    const vecs = toks.map(vec);
    return {
      query(title, text, k) {
        const q = vec([...tokens(title), ...tokens(title), ...tokens(text)]);
        return docs.map((d, i) => { let dot = 0; for (const [w, x] of q.v) { const y = vecs[i].v.get(w); if (y) dot += x * y; } return { id: d.id, title: d.title, score: Math.round((dot / (q.n * vecs[i].n)) * 1000) / 1000 }; })
          .sort((a, b) => b.score - a.score).slice(0, k || 5);
      },
    };
  }
  const label = (s) => (s >= 0.55 ? 'possible duplicate' : s >= 0.3 ? 'related' : 'weakly related');
  return { tokens, buildIndex, label };
}());
