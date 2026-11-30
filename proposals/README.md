# Research problem proposals

Anyone can propose a research problem for Open Unification. A proposal lives in `proposals/<your-login>-<slug>.json`
(schema: `schema/proposal.schema.json`) and is reviewed before it becomes a problem record.

## Kinds

These kinds can be proposed:

- open problem;
- subproblem of an existing record;
- conjecture;
- formalization task;
- computational investigation;
- reproducibility investigation;
- benchmark;
- request for independent verification;
- precisely formulated speculative question.

`tools/lib/proposals.mjs` → `KIND_CLASSES` maps each kind to the classifications it may take.

## How to propose

- Website: <https://openunification.github.io/open-unification/propose/>. The form keeps drafts in your browser,
  runs the advisory similarity check, and opens a pull request from your account.
- CLI: `node tools/ou.mjs propose <login> <slug> [--kind K]`, or `node tools/ou.mjs decompose <parent-ID> <login> <slug>`
  for a subproblem. Then run `node tools/ou.mjs proposal-check proposals/<file>.json`.
- GitHub: add the file in a pull request. Open it as a **draft PR** to refine it with others before review.

Set `"status": "submitted"` when the proposal is ready. Contributors may only set `draft` or `submitted`, and only for
their own files. The `review` section is reserved for maintainers and scientific reviewers (enforced by the guard
workflow).

## Review workflow

**Draft → Submitted → Under review → Revision requested → Accepted or Declined.**

The status is derived from the review history, which is never rewritten. Reviewers record actions with
`node tools/ou.mjs review-proposal <file> --by <reviewer> --action <action> --note "..."`. The actions are
`start-review`, `request-revision`, `request-literature-search`, `comment`, `decline` and `reopen`.

The reviewer checklist has nine items. Each must be confirmed before acceptance (`--check key=true,...`):

1. The statement is mathematically precise.
2. The problem is genuinely unresolved.
3. The cited literature supports its status.
4. It is not a duplicate.
5. It is scientifically meaningful.
6. The assumptions are coherent.
7. The resolution criteria are adequate.
8. The classification is correct.
9. The proposed dependencies are accurate.

**Additional rules:**

- **Scientific approval.** Open problems (classes A and B) need explicit approval (`--approve "basis"`) from a
  maintainer or scientific reviewer who did not author the proposal.
- **Duplicate detection is advisory.** The automated similarity check compares wording. It flags possible
  duplicates for reviewers and never decides equivalence, novelty or open status.
- **No self-decisions.** A proposer can never accept or decline their own proposal.
- **Unverified until accepted.** Until it is accepted, a proposal is shown as an *unverified proposal*.

Acceptance happens through `node tools/ou.mjs admit <file> --by <maintainer> --note "..."`. That command creates the
problem record as a `candidate`, with `origin` attribution, resolution criteria and proposed relations. It then marks
the proposal accepted.

## Attribution

Attribution keeps these separate:

- the **original formulation** in the literature (`attribution.literature_origin`, plus a reference with role
  `original-formulation`);
- the person who **added** the problem to Open Unification (the proposer);
- people who **refined** the formulation, **identified dependencies**, **developed resolution criteria** or searched
  the literature;
- whoever eventually **resolves** it, recorded through the ledger.

**Never present an existing conjecture as your own.** The validator rejects proposals that credit a contributor with
the original formulation of a literature question.

## Recognition

Submitting a proposal earns no Contribution Score. An accepted proposal earns 50 by default, recorded by a maintainer
with `node tools/ou.mjs accept proposals/<file>.json --points suggest --by <maintainer>`. Exceptional proposals may earn
more. See `docs/policies/POINTS.md`.
