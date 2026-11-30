# Scientific integrity policy

Open Unification is only useful if what it records is true. These rules apply to every contributor, human or AI,
and to maintainers.

## 1. No fabrication

- Never fabricate references, authors, DOIs, arXiv identifiers, data, computational output, review outcomes or
  claims of novelty. `tools/check-references.mjs` checks every arXiv identifier against the arXiv API, and the
  weekly `references` workflow repeats the check. A fabricated reference is grounds for rejection and, if found
  later, for reversal.
- Never describe a conjecture, research gap or open problem that the literature does not support. Uncertain ideas
  belong in class **F** (speculative). They are labelled so on the website and earn no points until made precise.

## 2. Honest classification

- Reproducing or formalizing a known result (class C/E) is valuable work and is credited as such. It is **not** an
  original discovery. The validator rejects `claimed-new` novelty on C, D, E and F problems.
- A formally valid proof of a mistranslated statement earns no discovery credit. Trusted Lean statements are
  audited separately from proofs (see SCIENTIFIC_REVIEW.md).
- Numerical evidence (tier 3) is never presented as a general proof.
- Mathematical consistency is never presented as physical correctness (tier 5).

## 3. Provisional status

Significant original claims remain **provisional** until independent, qualified human review. Provisional results
are labelled on the website. AI reviews may be attached as advice but are never presented as expert review.

## 4. Candidate records

Problem records curated with AI assistance, or not yet audited, carry `review_status: "candidate"` and a visible
warning. Moving a record to `literature-checked`, `reviewed` or `confirmed` requires a maintainer or named reviewer
and a `literature_verified` entry stating date, person and method.

## 5. Corrections and reversals

Errors are expected in research. When an accepted result is found to be wrong, a maintainer appends a reversal
entry to the ledger. History is never rewritten. Reporting an error in someone else's accepted result is a
creditable contribution, and so is reporting one in your own.

## 6. Misconduct

Plagiarism, fabricated attribution, undisclosed AI use, sock-puppet accounts, coordinated vote or claim manipulation,
and attempts to subvert verification lead to rejection, reversal of points and possible exclusion. See also
[CODE_OF_CONDUCT.md](../../CODE_OF_CONDUCT.md).
