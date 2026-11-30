# Points policy

Points recognise accepted contributions to this project. **They have no monetary value, cannot be transferred or
traded, and are not a measure of scientific merit.**

## Schedule (provisional, in `schema/taxonomy.json`)

| Contribution type | Points |
|---|---|
| benchmark-reproduction | 5–20 |
| formalization (known result) | 20–100 |
| literature-correction | 10–50 |
| problem-curation (new well-sourced record) | 5–30 |
| review (substantive review, verifier bug report) | 5–50 |
| counterexample | 50–250 |
| computational-result | 50–250 |
| lemma | 100–500 |
| subproblem-solution (class B only) | 250–1,000 |
| open-problem-solution (class A only) | 1,000–10,000 |
| major-breakthrough | decided independently by maintainers and reviewers |

An award can never exceed the problem's point value (except a major breakthrough). The validator enforces this.

## Rules enforced by `tools/validate.mjs`

- Awards happen only after acceptance, through `node tools/ou.mjs accept`, by a listed maintainer, in a reviewed PR.
- One award per submission (no double counting). Award types must be compatible with the problem class.
- The ledger is append-only and hash-chained: any edit to a past entry breaks the chain and fails CI.
- Reversals reference the original award, negate it exactly, and can happen only once.
- Demonstration entries are recorded but excluded from rankings and statistics.

## Anti-abuse

Maintainers decline awards for trivial variations, duplicate submissions, split-up results ("salami slicing") and
coordinated claim farming. The guard workflow blocks PRs that place submissions under another user's login or edit
points or review fields.
