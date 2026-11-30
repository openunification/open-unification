# Scientific review policy

Each submission is verified on one or more tiers. CI results are necessary but never sufficient: a human
maintainer always decides acceptance.

| Tier | Pathway | Automated check | Human check |
|---|---|---|---|
| 1 | Formal (Lean 4 + Mathlib, pinned) | `verification/lean/check_submission.py`: compiles in isolation, type equals trusted statement, standard axioms only, lint | statement audit (below); scope and novelty |
| 2 | Symbolic (SymPy/EinsteinPy, pinned) | `verification/symbolic/run_derivation.py` in an isolated process | assumptions and domain conditions are explicit and correct |
| 3 | Computational | as tier 2; error analysis required | independent reproduction by a second person; limitations stated |
| 4 | Scientific review | manifest validation | structured review (below) by at least one qualified reviewer, two for significant claims |
| 5 | Physical validity | — | established limits, observations, predictions, testability |

## Statement audit (tier 1)

Before a Lean statement becomes trusted (`formal/OpenUnification/Statements/`), a reviewer other than its author must
confirm in the PR that:
1. it faithfully expresses the problem record (no strengthened hypotheses, no weakened conclusion, no vacuity);
2. its definitions match the literature, or deviations are documented in the record;
3. trivial "solutions" are ruled out, for example by a sanity lemma checked in CI.

Trusted statements live in protected paths and change only through maintainer-reviewed PRs.

## Structured review form (tiers 4–5)

Reviewers answer, in the PR:
1. **Correctness:** is every step valid? List gaps.
2. **Assumptions:** are they stated, and are they reasonable?
3. **Novelty:** is the result new? Cite the closest prior work.
4. **Relevance:** does it advance the stated problem?
5. **Physical validity (tier 5):** limits, observational consistency, predictions, testability.
6. **Recommendation:** accept / accept as partial progress / revise / reject, with confidence.

Reviewers must state their qualifications and any conflicts of interest. AI-generated review text must be labelled
as such.

## Provisional results

Original claims on class A/B problems remain **provisional** until two independent qualified reviewers recommend
acceptance. Until then the website labels them provisional and points are held at the partial-progress level.
