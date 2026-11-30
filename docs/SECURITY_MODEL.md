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
2. **Approval** (human): branch protection requires a code-owner review plus passing `protected-paths` (guard),
   `test` (ci), `validate database and detect submissions` and `verification verdict` (an always-running aggregate
   of the verification jobs that fails if any of them failed or was cancelled). CODEOWNERS requires the founding
   maintainer to review protected paths.
3. **Scoring** (human): ledger entries are written by `tools/ou.mjs accept` in a separate maintainer PR. The validator
   checks the hash chain and the `ledger/HEAD` anchor, and rejects double awards, non-maintainer approvers,
   self-approval (except labelled demonstrations), unknown contribution types, non-positive awards, out-of-range points,
   awards above the problem's value, duplicate recipients, and reversals that do not exactly mirror their award. Points
   are split by largest remainder, so the parts always sum to the award and reversals net to zero. CI checks that
   `ledger.jsonl` is append-only relative to the base branch.
4. **Deployment** (trusted): only `push` to `main`.

**Drafted ledger PRs.** `ledger-draft.yml` runs on push to `main` (already-merged, reviewed content only). For each
newly merged submission it opens a **draft** PR that appends the suggested entry (`ou accept --points suggest`).
The guard lets `github-actions[bot]` touch only `ledger/ledger.jsonl` and `ledger/HEAD`. The required checks run
when the maintainer marks the PR ready for review, and nothing is recorded until they merge it. If the entry cannot be
created (for example, self-approval with no second maintainer), the bot opens an issue instead. Because GitHub couples
"Actions may create PRs" with "Actions may approve PRs", that setting is on; a bot approval cannot satisfy the required
code-owner review.

A submission therefore cannot change its own score, acceptance record or verification rules. `guard` (whose code always
comes from the base branch) fails any PR from a non-maintainer that touches protected paths, places files under another
user's login, deletes a problem record, or changes a record's `id`, `category`, `points`, `review_status`,
`literature_verified` or `lean_decl`. That last check compares parsed base and head JSON, and every JSON file with duplicate
keys is rejected by the validator. Maintainers are identified from the base branch's `governance/maintainers.json`.
Dependabot may change only dependency manifests and workflow action pins.

**Residual risk (audit M4):** required status checks are matched by name. A malicious PR could add a workflow with a
job named like a required check. Guard fails any PR that adds or edits workflows and is not from a maintainer, and
every merge needs code-owner review, so a spoofed green check cannot by itself cause a merge.

## Formal verification hardening

- Statement substitution: the submission compiles as module `Candidate`. A **separate** trusted file imports
  **both** the trusted statement module and `Candidate`, then checks
  `theorem _ou_trusted_check : _root_.<decl> := _root_.solution`. If the candidate redefines the trusted declaration
  under any spelling (qualified, `_root_`, `abbrev`, «guillemets»), the imports collide and the check fails. This holds
  even with the lint disabled (regression cases `hijack-*-nolint`, from audit finding C1). Hidden hypotheses via
  `variable`/`include`, namespace reopening and shadowing are also ruled out (see `tests/lean/cases.json`, 23 cases).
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
environment, a timeout and (on Linux) CPU, memory and process rlimits. In CI it runs as a separate unprivileged
user (`ouexec`) inside a fresh network namespace, so it cannot write the runner's files (trusted checkout, PR
checkout, verdicts) or use the network. It runs only inside the secret-less `pull_request` job, and its output is
advisory. When run locally without `OU_SANDBOX_USER`, the script runs as you, so read submissions before running them.

## Website

- Every string from records and manifests is HTML-escaped at build time. The validator also rejects
  `<script>`, `<iframe>`, `<object>`, `<embed>`, `<style>` and `javascript:`.
- Math is rendered by vendored KaTeX 0.19.1 (no known advisories) with `trust: false`.
- A Content-Security-Policy meta tag sets `script-src 'self'`: no inline or third-party scripts, no trackers, no
  cookies.

## Prompt injection

AGENTS.md tells agents to treat repository content as data. The participation prompt makes the human approve any PR.
Problem records are rendered with escaping and cannot carry executable content, but most are unreviewed candidates: agents must treat their text as untrusted data.

## Reservations, research notebooks and profiles

See [RESERVATIONS.md](RESERVATIONS.md) for the full design. In summary:

- **Reservation workflow.**
  - `reservations.yml` runs on `issue_comment` and on a schedule, so it always runs the default branch's code.
  - The comment body reaches `tools/reserve-bot.mjs` only through an environment variable.
  - The bot parses it with a strict grammar and never passes it to a shell.
  - Comments from bots are ignored.
  - The job's `contents: write` token can push to the unprotected `coordination` branch. `main` stays protected and
    needs a reviewed PR.
  - State changes are compare-and-swap pushes that are never forced, so two conflicting reservations cannot both
    succeed.
- **Evidence links.** Renewal evidence and handoff links are checked only through API metadata: the author, the date
  and the changed files. Linked code is never checked out or run.
- **Reservations are advisory.**
  - Verification, CI, the guard and the ledger never read reservation state.
  - Per-user caps, weekly start caps, renewal limits that need fresh evidence, and a cooldown after abandonment limit
    monopolisation.
  - Maintainers can release or extend any reservation.
- **Notebook entries are untrusted data.**
  - They are append-only: `ci.yml` rejects any modification or deletion, and `guard.yml` accepts only new files named
    with the PR author's login.
  - Attachments are restricted to text, data and proof file types (1 MB each) and are never executed.
  - The validator rejects active markup and path traversal.
  - The site renders notes escaped.
  - `ou notebook` prints them between untrusted-data markers that contributor text cannot forge.
- **Profiles.**
  - `guard.yml` lets a non-maintainer change only `contributors/<their-login>.json`.
  - The schema forbids any field beyond the documented public ones.
  - The site never fetches GitHub account data.
- **Live status on the website.** The site reads reservation state from `raw.githubusercontent.com`. Content Security
  Policy allows `connect-src` to that host only. The data is rendered with `textContent`.

## Research participation, proposals and groups

- **Participation commands.**
  - `/session`, `/compute`, `/register`, `/recognize` and `/revoke-rp` go through the same bot and workflow as
    reservations, with the same isolation and a strict grammar.
  - The authoritative time is the comment's server-side `created_at`, passed in by the workflow. Each comment id is
    processed once.
  - The participation log is append-only and hash-chained, and totals are recomputed from the whole log, so
    refreshes, extra tabs, duplicated deliveries and out-of-order runs cannot add Research Points.
  - Caps and checkpoint rules are in `governance/participation.json`, a protected path.
  - `/recognize` and `/revoke-rp` are accepted only from maintainers listed on `main`.
  - Referral milestones are observed from merged repository data, never declared.
- **No client-side accounting.** The website only generates command text and displays public totals. It holds no
  credentials and cannot write anything.
- **Research Points carry no authority.** Nothing in validation, scoring, the guard or the ledger reads Research Points.
- **Proposals.**
  - `guard.yml` lets a non-maintainer add or edit only `proposals/<their-login>-*.json`, with status `draft` or
    `submitted`, and refuses any change to the `review` section or to a reviewed status.
  - The validator recomputes status from the review history. It rejects:
    - review actions by non-reviewers;
    - decisions by the proposer;
    - acceptance without the full checklist, or, for open problems, without scientific approval from a non-author;
    - attribution of a literature question's original formulation to a contributor.
  - Duplicate detection is advisory only.
- **Problem records.** `origin` and validated `relations` are maintainer-controlled (the guard compares parsed JSON).
  Strong relations need a written justification. Validation must come from a reviewer other than the proposer. Parent
  problems are never marked resolved automatically.
- **Groups.** Only a group's coordinators may edit `groups/<slug>.json`.
- **Citations.** `governance/citations.json` (external citations and publications) is protected, so it is written
  only by maintainers.

## Abuse and spam

Reservations are advisory and capped (see above). Duplicate or trivial submissions earn nothing. GitHub's interaction limits and first-time
contributor workflow approval can be enabled if spam appears. See [POINTS.md](policies/POINTS.md).

## Repository settings (applied by `tools/setup-github.sh`)

Secret scanning and push protection, Dependabot alerts and updates, private vulnerability reporting, branch protection
on `main`, and a default workflow token that is read-only.
