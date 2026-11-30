# Contribution Score policy

Open Unification keeps three separate measures (see also [docs/PARTICIPATION.md](../PARTICIPATION.md)):

| Measure | What it records | Source |
|---|---|---|
| **Contribution Score (CS)** | Reviewed, accepted scientific contributions | `ledger/ledger.jsonl` (this policy) |
| **Research Impact** | Recorded uses of a contribution: later accepted results relying on it, internal citations, replications, problems enabled, maintainer-verified external citations and publications | computed by `tools/lib/researchers.mjs` |
| **Research Points (RP)** | Recorded participation time (1 RP per 10 minutes) and community recognition | coordination branch, `participation/` |

None of them has monetary value, can be transferred or traded, or is a measure of scientific merit or an academic
qualification. CS never grows with time alone, RP are never converted into CS, and neither confers authority to approve
results. In this document "points" means Contribution Score.

## Schedule (provisional, in `schema/taxonomy.json`)

| Contribution type | Points |
|---|---|
| benchmark-reproduction | 5–20 |
| formalization (known result) | 20–100 |
| literature-correction | 10–50 |
| problem-curation (new well-sourced record) | 5–30 |
| review (substantive review, verifier bug report) | 5–50 |
| approach-elimination (rigorous no-go for an approach) | 20–150 |
| counterexample | 50–250 |
| special-case (problem settled in a restricted setting) | 50–300 |
| complexity-reduction (proved reduction to a simpler problem) | 50–300 |
| computational-result | 50–250 |
| lemma | 100–500 |
| subproblem-solution (class B only) | 250–1,000 |
| open-problem-solution (class A only) | 1,000–10,000 |
| major-breakthrough | decided independently by maintainers and reviewers |
| problem-proposal (accepted, admitted research problem) | 20–500, **50 by default** |
| problem-decomposition (validated subproblems or conditions) | 20–200 |
| replication (independent reproduction of an accepted result) | 10–150 |
| negative-result (reproducible, documented negative result) | 10–100 |
| research-handoff (high-quality notebook entry, accepted by a maintainer) | 5–30, 10 by default |

`schema/taxonomy.json` also groups these types into categories (`contribution_categories`) shown on the Recognition
page: original research, partial results, formalization, computation, replication and verification, curation and
review, and research continuity.

## Proposals

An accepted research-problem proposal earns 50 CS by default. Exceptionally significant, carefully formulated
proposals may receive more; maintainers record the reason. Credit is **never automatic**:

- The proposal must be accepted through the review workflow (`docs/governance` and `proposals/README.md`) with every
  checklist item confirmed. Open problems (classes A and B) also need explicit scientific approval from someone who
  did not author the proposal.
- `node tools/ou.mjs accept proposals/<file>.json` refuses proposals that are not accepted and admitted. The validator
  refuses `problem-proposal` awards whose recipients are not named in the proposal's attribution.
- Attribution separates the original formulation in the literature, the person who added the problem to Open
  Unification, people who refined it, identified dependencies or developed resolution criteria, and whoever eventually
  resolves it. The uploader is never credited with formulating an existing conjecture.

An award can never exceed the problem's point value (except a major breakthrough). The validator enforces this.

## Partial credit

Verified partial progress earns points through the types listed under `partial_credit` in `schema/taxonomy.json`:
lemma, special-case, counterexample, approach-elimination, computational-result, formalization, literature-correction
and complexity-reduction.

- **Verification first.** Every award needs a passing CI verification (tiers 1–3) or approval by a maintainer who is
  not a recipient (tiers 4–5).
- **Nothing for effort alone.** Time spent, compute used, submitted (unaccepted) proposals and unverified hypotheses
  earn **no** Contribution Score. Only accepted contributions reach the ledger. Time earns Research Points, which are
  separate. An exceptionally useful research-notebook handoff may be accepted by a maintainer as `research-handoff`.
- **Attribution carries forward.** A submission's `builds_on` lists the earlier results it uses. The ledger entry
  records the earlier awards (`builds_on`), and contributor pages show how often a person's results were built upon.
  Points stay with whoever earned them.
- **Authorship is separate from points.** The ledger's `authors` field records scientific authorship separately from
  point recipients. Organizational roles (`governance/maintainers.json`) are a third, independent record.

## Rules enforced by `tools/validate.mjs`

- Awards happen only after acceptance, through `node tools/ou.mjs accept`, by a listed maintainer, in a reviewed PR.
- One award per submission (no double counting). Award types must be compatible with the problem class.
- The ledger is append-only and hash-chained: any edit to a past entry breaks the chain and fails CI.
- Reversals reference the original award, negate it exactly, and can happen only once.
- Demonstration entries are recorded but excluded from rankings and statistics.
- `builds_on` may only reference earlier awards on the same problem or on one of its prerequisites or related problems.

## Anti-abuse

Maintainers decline awards for trivial variations, duplicate submissions, split-up results ("salami slicing") and
coordinated claim farming. The guard workflow blocks PRs that place submissions under another user's login or edit
points or review fields.
