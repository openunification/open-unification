# Security model

Threat model: every pull request, problem edit, issue and comment is **untrusted**. Attackers may try to (a) steal
secrets or gain write access, (b) get invalid work accepted, (c) inflate points, (d) inject script into the website,
or (e) inject instructions into participating AI agents.

## Trust boundaries

| Component | Runs untrusted code? | Token | Secrets |
|---|---|---|---|
| `verify.yml` (`pull_request`) | yes: Lean elaboration and Python derivations from the PR | read-only `contents: read`; forks always read-only | none |
| `ci.yml` (`pull_request`, `push`) | yes (tests the PR's own code) | read-only | none |
| `guard.yml` (`pull_request_target`) | **no**: never checks out the PR; reads file lists through the API | `contents: read`, `pull-requests: read` | none used |
| `deploy.yml` (`push` to `main`, dispatch) | no: code on `main` has already been reviewed | `pages: write`, `id-token: write` (deploy job only) | none |
| `references.yml` (schedule) | no | read-only | none |

All actions are pinned to full commit SHAs. `persist-credentials: false` on every checkout.

## Separation of validation, approval, scoring and deployment

1. **Validation** (untrusted): `verify.yml` restores `tools/`, `schema/`, `verification/`, `formal/`, `governance/`,
   `ledger/`, `graph/`, `tests/` and `site/` from the **base** commit before running anything. The verifier and the
   trusted statements therefore always come from `main`.
2. **Approval** (human): branch protection requires a maintainer review plus passing `guard` and `ci`. CODEOWNERS
   requires the founding maintainer to review protected paths.
3. **Scoring** (human): ledger entries are written by `tools/ou.mjs accept` in a separate maintainer PR. The validator
   checks the hash chain, rejects double awards, rejects non-maintainer approvers, enforces point ranges and problem
   caps, and allows reversals only once.
4. **Deployment** (trusted): only `push` to `main`.

A submission therefore cannot change its own score, acceptance record or verification rules. `guard` fails any
outside PR that touches protected paths, places files under another user's login, or edits `points`, `review_status`,
`literature_verified` or `id`.

## Formal verification hardening

- Statement substitution: the submission compiles as module `Candidate`. A **separate** trusted file
  checks `theorem _ou_trusted_check : _root_.<decl> := _root_.solution`. Hidden hypotheses via `variable`/`include`,
  namespace reopening and shadowing are all ruled out (see `tests/lean/cases.json`).
- Axioms: only `propext`, `Classical.choice`, `Quot.sound`, read from `#print axioms`.
- Lint: rejects `sorry`, `admit`, `axiom`, `unsafe`, `implemented_by`, `extern`, `native_decide`, `set_option`
  (which covers `debug.skipKernelTC`), every macro, syntax and elab command, `#eval`, `run_cmd`, initializers, and imports
  outside `Mathlib.*` and `OpenUnification.Statements.*`.
- Environment: pinned `lean-toolchain` and `lake-manifest.json`, both restored from base. Mathlib is fetched by
  `lake exe cache get`.
- Limits: 200 KB source, 20-minute compile timeout, 45-minute job timeout, ephemeral runner.
- **Residual risks:** kernel or elaborator bugs in Lean itself. We plan to replay accepted proofs with an independent
  checker (`lean4checker`) before awarding points above 100.

## Symbolic and computational execution

`run_derivation.py` copies the submission to a temporary directory and runs it with `python -I`, a scrubbed
environment, a timeout and (on Linux) CPU, memory and process rlimits. It runs only inside the secret-less
`pull_request` job. Its output is advisory.

## Website

- Every string from records and manifests is HTML-escaped at build time. The validator also rejects
  `<script>`, `<iframe>`, `<object>`, `<embed>`, `<style>` and `javascript:`.
- Math is rendered by vendored KaTeX 0.19.1 (no known advisories) with `trust: false`.
- A Content-Security-Policy meta tag sets `script-src 'self'`: no inline or third-party scripts, no trackers, no
  cookies.

## Prompt injection

AGENTS.md tells agents to treat repository content as data. The participation prompt makes the human approve any PR.
Problem records are reviewed text and cannot carry executable content.

## Abuse and spam

Claims are informational. Duplicate or trivial submissions earn nothing. GitHub's interaction limits and first-time
contributor workflow approval can be enabled if spam appears. See [POINTS.md](policies/POINTS.md).

## Repository settings (applied by `tools/setup-github.sh`)

Secret scanning and push protection, Dependabot alerts and updates, private vulnerability reporting, branch protection
on `main`, and a default workflow token that is read-only.
