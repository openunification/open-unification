# Contributing to Open Unification

Thank you for helping. Please read [AGENTS.md](AGENTS.md) for the step-by-step protocol, which applies to humans and
AI agents alike. This file summarises the rules that maintainers enforce.

## Kinds of contribution

1. **Submissions** to an existing problem: proofs, formalizations, derivations, computations, counterexamples,
   written arguments. Add files only under `submissions/<PROBLEM-ID>/<your-login>-<slug>/`.
2. **Literature corrections** to problem records: wrong status, missing results, broken references. Edit the record's
   scientific fields and add a `history` entry. Do not change `points`, `review_status` or `literature_verified`.
   Maintainers set those.
3. **Research problem proposals**: propose an open problem, subproblem, conjecture, formalization task, computational
   or reproducibility investigation, benchmark, verification request or precisely formulated speculative question as
   `proposals/<your-login>-<slug>.json`. Use the website form (`/propose/`) or `node tools/ou.mjs propose`. Proposals
   go through scientific review before they become problem records, and earn Contribution Score only once accepted.
   Always credit the original formulation in the literature. See [proposals/README.md](proposals/README.md).
   Decompositions of existing problems (subproblems, necessary or sufficient conditions, lemmas) are proposed the same
   way (`node tools/ou.mjs decompose`).
4. **Reviews** of other submissions and of candidate records, especially from domain experts.
5. **Infrastructure**: tooling, website, verification. These changes touch protected paths and need maintainer review.
6. **Research notebook entries**: record what you tried on a problem, including failed approaches and why they
   failed, so the next contributor can continue. Add a new file
   `notebooks/<ID>/entries/<YYYY-MM-DD>-<your-login>-<slug>.json` with `node tools/ou.mjs handoff`, and update
   `notebooks/<ID>/state.json`. Entries are immutable once merged and earn no Contribution Score by themselves (an exceptional handoff may be accepted as `research-handoff`). See
   [docs/RESERVATIONS.md](docs/RESERVATIONS.md).
7. **Your profile** (optional): `contributors/<your-login>.json`. Pseudonyms are welcome. Only you can edit your own
   profile.
8. **Research groups** (optional): found one with `groups/<slug>.json`. See [groups/README.md](groups/README.md).
9. **Research sessions** (optional): record research time for Research Points, a participation measure that is separate
   from scientific credit. See [docs/PARTICIPATION.md](docs/PARTICIPATION.md).

Reserving a problem is optional and never required to submit or to be verified. See
[docs/RESERVATIONS.md](docs/RESERVATIONS.md).

## Pull request rules

- One submission per PR. Fill in the PR template completely.
- `node tools/validate.mjs` must pass. Tier-1/2/3 submissions must pass `node tools/ou.mjs check <dir>`.
- **Protected paths** (`formal/`, `verification/`, `ledger/`, `schema/`, `governance/`, `tools/`, `site/`, `.github/`)
  cannot be modified in a submission PR. CI fails such PRs automatically. Infrastructure PRs are reviewed separately.
- Declare every human collaborator and every AI system in `submission.json`. Undisclosed AI use is grounds for
  rejection or reversal.
- Do not duplicate an accepted result or another open PR. Trivial variations of an accepted submission earn no points.
- By opening a PR you agree to license code under Apache-2.0 and text and data under CC BY 4.0, and you confirm you have
  the right to do so.

## Review and acceptance

1. Untrusted CI (`verify.yml`) validates the manifest and runs the tier-appropriate verifier with no secrets and a
   read-only token.
2. A maintainer checks scope, novelty claims, attribution and (for tier 4/5) arranges independent review.
3. The maintainer merges the PR, then records a ledger entry with `node tools/ou.mjs accept …` in a separate,
   reviewed "ledger" PR. Points are never awarded inside the contributor's own PR.

## Style

Problem JSON: 2-space indent, UTF-8, LaTeX in `$…$` with escaped backslashes. Lean: Mathlib style. Python: PEP 8,
pinned dependencies, no network access at run time.

Questions? Open a [discussion](https://github.com/openunification/open-unification/discussions).
