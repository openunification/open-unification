# Curation brief for problem-record workstreams (A1–A6)

You are curating research-problem records for Open Unification, an open-source collaboration on mathematical
and theoretical physics problems relevant to fundamental unification. Repository: C:\Users\micha\open-unification
(Windows; use the Bash tool with git-bash paths like /c/Users/micha/open-unification; node and python are available).

## Read first
- schema/problem.schema.json (exact record format; additionalProperties are rejected)
- schema/taxonomy.json (categories, classifications A–F, point ranges, difficulty scale)
- graph/branches.json (valid branch ids)
- problems/QFT/OU-QFT-001.json (worked example — match its tone and depth)

## Absolute integrity rules
1. NEVER fabricate a reference, conjecture, research gap, author, year, DOI or arXiv id. If you are not sure a paper
   exists with that id, do not cite it. Prefer famous, well-established papers and authoritative reviews you know well.
2. Every arXiv id you cite MUST be verified: run `node tools/check-references.mjs problems/<CAT> --write` and
   compare each returned arXiv title against the paper you intended. If the title does not match, fix or remove the
   reference. Every record must end with at least one verified reference (arXiv id, or a DOI/URL you are certain of;
   check URLs with `node tools/check-references.mjs problems/<CAT> --urls`). Do not invent DOIs; omit if unsure.
3. Status honesty: describe current status as you best know it, and say "as of the curator's knowledge; requires
   literature verification" where you are unsure about very recent developments. Keep `literature_verified: null`
   and `review_status: "candidate"` on every record — humans will audit later.
4. Classification honesty:
   - A only for genuinely open, literature-recognized problems. B for precise narrower open subproblems.
   - Resolved/known results become C (formalization task) or E (benchmark) with status.state "established-result".
   - D for reproducible computational/symbolic objectives (state: open/partially-resolved/established-result as fits).
   - F for speculative directions: status.state "speculative", points 0, and the statement must say it is speculative
     and not an established conjecture.
   - Points must be inside the class range in taxonomy.json (A 1000–10000 — reserve ≥8000 for Millennium-level
     or field-defining problems; B 250–1000; C 20–100; D 50–250; E 5–20; F 0).
5. No hype. `unification_relevance` must be sober; never claim that solving a problem yields a unified theory.
6. Aim for a mix: roughly 35–45% A/B, 25–35% C/E (include several elementary, Lean/Mathlib-formalizable
   identities or theorems, e.g. algebraic identities in special relativity, properties of Pauli matrices, Schwarzschild
   quantities, commutator identities), 10–20% D, ≤10% F.
7. Quality over quantity: if the literature does not support enough rigorous problems in your category, write fewer
   and say so in your final report. Do not pad with near-duplicates.

## Mechanics
- File path: problems/<CAT>/OU-<CAT>-NNN.json, ids numbered 001, 002, ... (OU-QFT-001 already exists; QFT starts at 002).
- 2-space-indented JSON, UTF-8. LaTeX inside JSON strings needs escaped backslashes (\mathbb).
- history: [{"date":"2026-11-29","actor":"open-unification-curation","change":"Initial record created (AI-assisted curation; pending human review).","ai_model":"<your model id>"}]
- prerequisites = STRICT logical dependencies only; related = soft links. Only reference ids that exist in YOUR
  category set (or OU-QFT-001). Cross-category links will be added in a later integration pass — list suggested
  cross-category links in your final report instead.
- formalization: {"status":"none","lean_decl":null} (or "definitions-needed" for problems whose objects are not in Mathlib).
- Run `node tools/validate.mjs` until it reports no errors for your files (errors in other categories are not yours;
  do not touch other workstreams' directories).

## Final report (keep it short)
Counts by classification, any shortfall and why, references you removed because they failed verification,
suggested cross-category links (id -> id, reason), and the list of C/E records that are good Lean candidates.
