# Curation brief for problem-record workstreams

You are curating research-problem records for Open Unification, an open-source collaboration on open problems in
theoretical and mathematical physics. Repository: C:\Users\micha\open-unification (Windows; use the Bash tool with
git-bash paths like /c/Users/micha/open-unification; node and python are available). The database has two sections:
**Unification core** (QG, GR, QFT, GAUGE, BHQI, GEO, COSMO, STR, QF, XT) and **Wider theoretical physics** (CMT, STAT,
FLU, PHEN, NUC, ASTRO, PLAS, QIC, AMO, DYN, MP). Category names and sections are in schema/taxonomy.json.

## Goal of this round

Build as complete a catalogue as the literature supports of the **recognized open problems** in your category: the
questions that reviews, problem lists in papers, community surveys and textbooks identify as open, plus precise
open subproblems, known results worth formalizing or reproducing, and computational objectives. Breadth matters: cover
every subfield of your category, not only the famous headline problems. Aim for **80–150 records** when the field is
large enough. If the literature genuinely supports fewer distinct, well-posed problems, write fewer and say so. Never
pad: no near-duplicates, no trivial variants, no invented problems.

## Read first
- schema/problem.schema.json (exact record format; additionalProperties are rejected)
- schema/taxonomy.json (categories, sections, classifications A–F, point ranges, difficulty scale)
- graph/branches.json (valid branch ids; use the branches that genuinely fit, 1–3 per record)
- problems/QFT/OU-QFT-001.json and problems/QG/OU-QG-014.json (worked examples; match their tone and depth)
- The existing records in YOUR category directory, if any (do not duplicate them), and the titles of all existing
  records: `node tools/ou.mjs list --json` (so you do not duplicate another category's problem)

## Absolute integrity rules
1. NEVER fabricate a reference, conjecture, research gap, author, year, DOI or arXiv id. If you are not sure a paper
   exists with that id, do not cite it. Prefer famous, well-established papers and authoritative reviews you know well.
2. Every arXiv id you cite MUST be verified: run `node tools/check-references.mjs problems/<CAT> --write` and compare
   each returned arXiv title against the paper you intended. If the title does not match, fix or remove the reference.
   Every record must have at least one verified reference (arXiv id, or a DOI/URL you are certain of; check URLs with
   `node tools/check-references.mjs problems/<CAT> --urls`). Do not invent DOIs; omit if unsure. The checker is shared
   with other curators and paces itself; it may wait. Do not work around it.
3. **Write everything in your own words.** Do not copy or closely paraphrase text from encyclopedias (including
   Wikipedia's lists of unsolved problems), other problem databases or collections, or papers. You may use such lists
   only to find problems; then describe each problem yourself and cite the primary or review literature, never the list.
   Short standard technical phrases and paper titles are fine.
4. Status honesty: describe current status as you best know it, and say "as of the curator's knowledge; requires
   literature verification" where you are unsure about recent developments. Keep `literature_verified: null` and
   `review_status: "candidate"` on every record.
5. Classification honesty:
   - A only for genuinely open, literature-recognized problems. B for precise narrower open subproblems.
   - Resolved/known results become C (formalization task) or E (benchmark) with status.state "established-result".
   - D for reproducible computational/symbolic objectives.
   - F for speculative directions: status.state "speculative", points 0, and the statement must say it is speculative
     and not an established conjecture.
   - Points must be inside the class range in taxonomy.json (A 1000–10000, with 8000 or more reserved for
     Millennium-level or field-defining problems; B 250–1000; C 20–100; D 50–250; E 5–20; F 0).
   - Target mix: about 45–60% A/B, 20–30% C/E (include elementary, Lean/Mathlib-formalizable statements where they
     exist), 10–20% D, 5% or less F.
6. No hype. `unification_relevance` must be sober. For Wider theoretical physics records, say plainly how (and how
   indirectly) the problem bears on fundamental physics; "Indirect: ..." is a fine start. Never claim that solving a
   problem yields a unified theory.

## Mechanics
- File path: problems/<CAT>/OU-<CAT>-NNN.json. Continue numbering after the highest existing id in your directory
  (start at 001 for a new category). IDs are permanent; never renumber.
- 2-space-indented JSON, UTF-8, no duplicate keys. LaTeX inside JSON strings needs escaped backslashes (\\mathbb).
- history: [{"date":"2026-11-30","actor":"open-unification-curation","change":"Initial record created (AI-assisted curation; pending human review).","ai_model":"<your model id>"}]
- prerequisites = STRICT logical dependencies only; related = soft links. Only reference ids that exist (in your own
  new set or anywhere in problems/). Suggest other cross-category links in your final report.
- formalization: {"status":"none","lean_decl":null} (or "definitions-needed" where the objects are not in Mathlib).
- Write ONLY inside your own category directory. Do not run git. Run `node tools/validate.mjs` until it reports no
  errors for your files (errors in other directories belong to other curators who are working at the same time).

## Final report (keep it short)
Counts by classification, subfields covered, any shortfall and why, references removed because they failed
verification, suggested cross-category links (id -> id, reason), and the C/E records that are good Lean candidates.
