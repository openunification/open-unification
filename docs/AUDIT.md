# Pre-launch audit (workstream A12)

- **Date:** 2026-11-29 (UTC)
- **Commit audited:** `d5266e0` (branch `fix/mobile-graph-layout`; `main` = `d26e332`), live site built from `d26e332`
- **Auditor:** an AI agent (Claude, model `claude-opus-5-5`) acting as an independent reviewer. It did not build the platform.
  **The scientific checks below are an AI audit, not a review by a qualified human scientist**, and they do not
  replace the human review that the `candidate` banners promise.
- **Method:** I read the workflows, verifier, validator, scoring and site code. I ran the test suites. I built
  adversarial Lean submissions and ledger files in a scratch directory outside the repository, made read-only
  `gh api` calls, and fetched the live site and API with curl. I made no pushes, PRs, issues or settings changes.

## Verdict: **not ready** (it becomes launch-ready with caveats once C1 and H1 are fixed)

Most of the infrastructure is sound:

- Workflows never expose a write token or secrets to PR code.
- Actions are pinned to commit SHAs.
- The site escapes every field, and KaTeX runs with `trust:false`.
- Statistics are computed, not hard-coded.
- No secrets are committed.

One defect breaks the central promise of the platform. **The tier-1 Lean verifier accepts a proof of `True` as a
solution to any problem with a trusted statement (C1).** I confirmed this by running the verifier locally. A
submission only has to define the trusted declaration name itself. Because the CI job runs the same code, it would
report PASS. A second defect lets an outside contributor change a problem's `points` or `review_status` past the
automated guard by using a duplicate JSON key (H1, confirmed). Both are cheap to fix. Fixes for both are given below,
and the C1 fix was tested on a scratch copy of the checker.

## Findings

| ID | Severity | Area | Finding | Status |
|---|---|---|---|---|
| C1 | **critical** | Lean verifier | Statement hijack: the submission can declare `def OpenUnification.Statements.OU_GR_901 : Prop := True`. `Check.lean` never imports the trusted statement, so `True` is accepted | confirmed locally |
| H1 | **high** | guard.yml / validator | A duplicate JSON key appended to an existing line overrides `points`/`review_status`, and neither the guard's diff grep nor the validator catches it | confirmed locally |
| M1 | medium | branch protection | Tier-1/2/3 verification jobs are not required checks, so a PR whose Lean check fails is still mergeable (PR #5) | confirmed on GitHub |
| M2 | medium | guard.yml | Founding maintainer's `author_association` is `CONTRIBUTOR` (private org membership), so maintainer and Dependabot PRs fail the required `protected-paths` check and only admin bypass can merge them | confirmed on GitHub (PR #6, #1, #3, #4) |
| M3 | medium | guard.yml | File list capped at 3000 by the API, and `patch` is absent for large diffs. Both silently skip checks | by code reading / API docs |
| M4 | medium | required checks | `test` and `validate database…` come from PR-controlled workflow files, and `protected-paths` can be shadowed by a PR-added job with the same name | by reasoning, not exploited |
| M5 | medium | scoring | Per-recipient `Math.round` plus allowed duplicate recipients inflates points (5 → 10), and a full reversal leaves a net +2 | confirmed locally |
| M6 | medium | ledger validator | Reversal recipients are not checked against the award, so a reversal can debit an unrelated user | confirmed locally |
| M7 | medium | ledger validator | Unknown `type`, negative award points, and an unbounded `major-breakthrough` on any class (1,000,000 pts on a class-E benchmark) all validate | confirmed locally |
| M8 | medium | symbolic runner | The untrusted `derivation.py` runs as the runner user. It can read and write the workspace (`trusted/`, `pr/`, `verdicts/`). The docstring claim "cannot see the repository" is false | by code reading |
| L1 | low | ledger | The last ledger entry can be edited without breaking the chain (no anchored head hash) | confirmed locally |
| L2 | low | ledger | Self-approval allowed (`approved_by` may be a recipient) | confirmed locally; inherent with one maintainer |
| L3 | low | verify.yml | Base-restore `git checkout BASE -- dirs` does not delete files the PR *added* under protected dirs | by code reading; not currently exploitable |
| L4 | low | Lean verifier | `verification.artifact` is not constrained in the checker, so `../other/Proof.lean` is accepted (the validator's schema blocks it in CI) | confirmed locally |
| L5 | low | Lean verifier | `#guard`/`#reduce` compile-time evaluation is allowed, contrary to the docstring (pure code only, so DoS at most) | confirmed locally |
| L6 | low | ledger | Ledger `demonstration` flag is not cross-checked with the manifest, and a reversal may precede its award | by code reading |
| L7 | low | docs | Inaccurate security claims in AGENTS.md:25, docs/SECURITY_MODEL.md:67, formal/lakefile.toml:2, run_derivation.py:7 | by reading |
| L8 | low | site | Results-page category map (site/build.mjs:342) omits `major-breakthrough`, which is counted as "curation" | by reading |
| L9 | low | data | OU-GR-901 is `literature-checked` by AI tooling "awaiting maintainer confirmation", but the taxonomy defines that status as checked by a maintainer | by reading |
| L10 | low | science | OU-QFT-011 status misdescribes the 6d obstruction. OU-GEO-008 omits Segal–Selby | AI judgement |
| I1 | info | deploy | First push-triggered deploy failed (Pages not yet enabled). Only a manual dispatch has deployed. Push-triggered auto-deploy not yet demonstrated | GitHub runs |
| I2 | info | branch protection | `enforce_admins: false`, `require_last_push_approval: false`, required checks have `app_id: null` | gh api |
| I3 | info | site | CSP is a `<meta>` tag (GitHub Pages cannot set headers), so there is no `frame-ancestors`. Otherwise strict (`script-src 'self'`) | by reading |

## Details

### C1 — Lean statement hijack (critical)

**Where:** `verification/lean/check_submission.py:119-123` writes `Check.lean` as:

```
import Candidate
theorem _ou_trusted_check : _root_.{decl} := _root_.solution
```

The trusted module `OpenUnification.Statements.<ID>` is never imported, so `{decl}` resolves to whatever `Candidate`
defines. The lint at line 42 forbids only the spelling `namespace OpenUnification`.

**Reproduction.** Each submission dir had `submission.json` = `{"problem":"OU-GR-901","verification":{"tier":1,"artifact":"Proof.lean"}}`.

```lean
def OpenUnification.Statements.OU_GR_901 : Prop := True
theorem solution : OpenUnification.Statements.OU_GR_901 := trivial
```

`python verification/lean/check_submission.py <dir>` returns `"passed": true, "errors": [], "axioms": []`. These
variants also pass:

- `def _root_.OpenUnification.Statements.OU_GR_901` (with a Mathlib import)
- `abbrev OpenUnification.Statements.OU_GR_901 := True`
- `namespace «OpenUnification».Statements … end` (guillemets evade the namespace regex)

CI runs the same function on `pr/<dir>` with `--trusted-root trusted`, so the `tier 1 — Lean kernel check` job and
the `ci.yml` re-check loop would report PASS. The 13 cases in `tests/lean/cases.json` all pass and do not cover this.

**Fix (tested).** I added `f"import {decl}\n"` after `"import Candidate\n"` in a scratch copy of the checker. All
four hijack variants were then rejected (a clashing declaration is an error), and the valid proof still passed. I
also recommend these changes:

- Derive the module name from the trusted record explicitly rather than assuming that the module name equals the
  declaration name.
- Reject any `Candidate` that declares a constant whose name starts with `OpenUnification.`. Run a trusted Lean
  script over the compiled environment for this, rather than a regex.
- Add the four variants above to `cases.json`.
- Run `lean4checker` (already planned in docs/SECURITY_MODEL.md) on every accepted proof, not only those above 100 points.

**Other attempts that were correctly rejected:**

- `sorry` hidden in `Classical.choice`
- `namespace` hijack split over lines
- `unsafeBaseIO` file write inside `#guard` (the kernel rejects the unsafe declaration)
- `include`/`variable` hidden hypotheses
- a weakened statement

`open … in`, `attribute`, `instance`, `local notation`, `export` and `@[simp]` tricks cannot change the type check
once the trusted module is imported (it is checked by constant name and defeq). They only matter while C1 is open.

**`python tests/lean/run_cases.py`:** 13 correct, 0 wrong (52 s, local Mathlib build).

### H1 — guard bypass with duplicate JSON keys (high)

**Where:** `.github/workflows/guard.yml:52-53` greps the unified diff for lines that begin with `+`/`-` followed by
`"points"`, `"review_status"`, `"literature_verified"`, `"id"` or `"value"`. `tools/lib/data.mjs:7` uses `JSON.parse`,
where the last duplicate key wins. Nothing checks formatting.

**Reproduction (scratch copy).** I changed only the last line of `problems/COSMO/OU-COSMO-002.json` from `  ]` to
`  ], "points": {"value": 10000, "rationale": "x"}, "review_status": "candidate"`. The effective points went from
2500 to 10000, `node tools/validate.mjs` reported `OK: database valid.`, and the guard's grep did not match. Only
code-owner review would stop it, and the visible diff is one line that does not start with the key.

**Fix:**

- In the guard, fetch base and head contents through the API (`gh api repos/$REPO/contents/<path>?ref=<sha>`, no
  checkout) and compare the protected fields after parsing.
- In the validator, require canonical formatting (`JSON.stringify(rec, null, 2) + "\n" === text`), which also rules
  out duplicate keys.
- Protect `classification`, `formalization` and `status.state` too, or document that they are editable.

### M1 — verification is not a required check

The required contexts are `protected-paths`, `test`, and `validate database and detect submissions` (`gh api …/branches/main/protection`).
On PR #5 (the deliberately invalid weakened statement), `tier 1 — Lean kernel check` fails while all three required
checks pass. Being advisory is a documented choice, but in practice nothing but the reviewer's memory stops an
invalid submission from being merged.

**Fix:** add an always-running aggregate job (for example `verify-verdict`) that fails when any detected submission
fails, and make it required. A skipped job counts as passing, so the aggregate must not be skippable.

### M2 — guard blocks the maintainer and Dependabot

The guard log for PR #6 shows `author=mjg397 association=CONTRIBUTOR` and then an error. The org membership is
private, so GitHub reports `CONTRIBUTOR` rather than `MEMBER`. All three Dependabot PRs fail the guard for the same
reason. Because `enforce_admins` is false, every infrastructure change now needs an admin bypass, which makes
bypassing routine.

**Fix:** check `governance/maintainers.json` from the base branch (via the API), or call
`gh api orgs/<org>/members/<login>`, instead of `author_association`. Allow-list `dependabot[bot]` for dependency
manifests only.

### M3 — guard blind spots for large PRs

`GET /pulls/{n}/files` returns at most 3000 files. A PR with more than 3000 changed files can hide a protected-path
change. The `.patch` field is omitted for large or binary diffs, and `// ""` then makes the field check pass.

**Fix:** fail when `github.event.pull_request.changed_files > 3000`, and fail when a `problems/` file has no `patch`.

### M4 — spoofable required checks (not exploited)

For `pull_request` events GitHub runs the workflow files from the PR's merge commit. So `test` (ci.yml) and
`validate database…` (verify.yml) are whatever the PR says. A PR that edits `.github/` fails the guard, which runs
from base. However, the required contexts have `app_id: null`, and a PR can add a workflow with a job named
`protected-paths` that succeeds. I did not test how GitHub resolves two check runs with the same name (I made no
PRs). Treat it as a risk.

**Fix:**

- Have the guard post a commit status with a unique context using `statuses: write`. Fork PR workflows cannot post
  statuses with their read-only token.
- Require that status context instead of a job name. Better still, use a repository ruleset with required workflows.
- Reviewers must reject any PR that touches `.github/`.

### M5, M6, M7 — points integrity

The tests used a scratch copy of the repository, ledgers built with a correct hash chain, and the real
`validate.mjs` and `scoring.mjs`. Every case below validated as `OK: database valid.`:

| Scenario | Leaderboard result |
|---|---|
| award 5 pts, recipients `eve 0.5, eve 0.5` | (before reversal) eve 6 |
| …then reversal with same recipients | eve **+2** after full reversal (`Math.round(2.5)=3`, `Math.round(-2.5)=-2`) |
| award 5 pts to 10 × `eve 0.1` | eve **10 points, accepted = 10** |
| award to eve, reversal recipients `victim` | eve 5, victim −5 |
| `major-breakthrough`, 1,000,000 pts on OU-GR-901 (class E) | eve 1,000,000 |
| `type: "made-up-type"`, points −50 to victim | victim −50 |

The code involved is `tools/lib/scoring.mjs:26-32` and `tools/validate.mjs:115-135`. `ou.mjs reverse` copies the
recipients correctly, so the CLI path is safe. The validator, however, is the advertised gate for hand-edited ledger
PRs.

**Fixes:**

- Reject duplicate recipient logins.
- Store integer per-recipient points in the entry, computed by largest-remainder allocation, and require them to sum
  to `points`.
- Require reversal recipients and points to mirror the award exactly.
- Reject unknown types and non-positive award points.
- Make `major-breakthrough` require a class with `discovery_credit` and a second approver.
- Count `accepted` once per award, not once per recipient row.

### M8 — symbolic runner isolation is overstated

`run_derivation.py` copies the submission to a temp dir and uses `python -I` with a scrubbed environment. The
process still runs as the runner user and can read or write absolute paths: `$GITHUB_WORKSPACE/trusted`, `pr/`, and
`verdicts/` for other submissions in the same PR, which are processed in a loop at verify.yml:138-142. It could
alter later verdicts or the trusted runner script. The token is read-only and there are no secrets, so the impact is
limited to faking advisory verdicts. Tier-2/3 PASS is in any case self-reported by the script.

**Fix:**

- Enforce one submission per PR, or run each derivation in its own job or container (`docker run --network none
  --read-only`).
- Write verdicts outside any directory the script can reach.
- Correct the docstring.

### Low and info items (evidence)

- **L1.** After a change to the last line's recipients, `validate.mjs` reported OK. A change to line 1 reported
  `prev_hash mismatch`. Fix: publish the head hash in each deploy and in a signed tag.
- **L2.** `approved_by: mjg397` with recipient `mjg397` validated OK. Document this until a second maintainer exists.
- **L3.** `.github/workflows/verify.yml:37`. Use a separate trusted checkout, as the `lean` and `symbolic` jobs do.
- **L4.** `"artifact":"../a1_dotted_hijack/Proof.lean"` passed in the checker. `schema/submission.schema.json`
  blocks `/`. Fix: enforce `^[A-Za-z0-9_.-]+\.lean$` and `resolve().is_relative_to(sub_dir)` in the checker.
- **L5.** `#guard (List.range 5).length == 5` and `#reduce` compile and pass. Fix: add `#guard`, `#reduce` and
  `#eval!` to the lint list, or correct the docstring.
- **L6.** `tools/validate.mjs:130` indexes the whole ledger, so the reversal target may be a later entry.
  `entry.demonstration` is never compared to the manifest's `demonstration`.
- **L7.** Each of these documents overstates something:
  - AGENTS.md:25 says edits to status fields "are rejected automatically". Only 4 fields are checked.
  - docs/SECURITY_MODEL.md:67 says "Problem records are reviewed text", but 251 of 252 are `candidate`.
  - formal/lakefile.toml:2 names a "check-protected-paths CI job". It is `protected-paths`.
  - verification/symbolic/run_derivation.py:7 says the script "cannot see the repository".
- **I1.** Run 46350553844 (push) failed at `configure-pages` with "Get Pages site failed". Run 46350620391
  (workflow_dispatch) succeeded.

### Things checked and found sound

- **Tokens.** No workflow gives a write token to PR code. `deploy.yml` runs only on `push`/dispatch, with
  `pages: write` limited to the deploy job.
- **No PR checkout under `pull_request_target`.** `guard.yml` does not check out the PR. Every `${{ }}` value is
  passed through `env:` and never interpolated into `run:`. Submission dirs are restricted by regex
  (`verify.yml:48`) before they reach the shell or `node -e`.
- **Checkout and actions hygiene.** `persist-credentials: false` is set everywhere, and actions are SHA-pinned.
- **Repository settings.** The default workflow token is read; Actions cannot approve PRs. First-time contributor
  approval is on. Secret scanning and push protection are on.
- **Site rendering.**
  - `esc()` is applied to every record, manifest and ledger string.
  - Reference `url` must match `^https://`, and the validator rejects `javascript:` and `<script` and similar tags.
  - KaTeX runs with `trust:false`.
  - The graph and filter JS use `textContent` or escaped `innerHTML`.
- **Statistics.** Every number on the home, problems and leaderboard pages comes from `problems/` and `ledger/` at
  build time. I found no hard-coded counts.
- **Secrets.** `git grep` for GitHub/AWS/Slack/Google tokens, private keys and e-mail addresses found nothing. Commit
  author e-mails are GitHub `noreply` addresses.

## Trusted Lean statements vs. problem records

| Record | Lean statement faithful? | Notes |
|---|---|---|
| OU-GR-901 (E, 5) | yes | Identical to the record's formula. The statement is true (`γ²(1−v²)(t²−x²)` factorisation). |
| OU-GR-024 (C, 30) | yes | All listed identities included. `r₊²+a²=2Mr₊` appears only through `4π(r₊²+a²)=8πMr₊` (equivalent). Closed forms are definitions, as disclosed. |
| OU-GR-026 (C, 30) | yes | States `M_irr²≥M²/2` and `M_irr²=M²/2 ↔ |a|=M`, which is equivalent to the record's `M_irr ≥ M/√2` (M_irr ≥ 0). The corollary `M−M_irr ≤ (1−1/√2)M` is not stated, but it follows. |
| OU-BHQI-009 (C, 30) | essentially | Proves `T′(M) = −1/(8πM²) < 0` rather than the record's `C = 1/T′ = −8πM²`. Same sign content, slightly weaker literal form. |
| OU-BHQI-013 (E, 10) | yes | I re-derived the identity by hand (`√(cL₀/6)=(r₊+r₋)/8G`, `√(c̄L̄₀/6)=(r₊−r₋)/8G`). Hypotheses `r₋≤r₊` and `ℓ,G>0` match. Cardy applicability is correctly placed in assumptions. |

None of the statements is vacuous or inconsistent. All are `def … : Prop` with no axioms.

## Scientific sample audit (AI judgement, not expert review)

**Sample.** `random.seed(2026); random.sample(sorted(glob('problems/*/*.json')), 25)` (Python 3, run from the repo
root on Windows).

**Overall result.** No record overclaims. Every open or partial status carries the disclaimer "as of the curator's
knowledge; requires literature verification". Classifications and point values are consistent with the taxonomy.
Every arXiv ID I checked points to the paper named in the citation; the `arxiv_title` values match. Two records have
issues, listed below.

| # | ID | Class / pts / state | Classification & points plausible? | Status honest? | Formal statement | References | Verdict |
|---|---|---|---|---|---|---|---|
| 1 | OU-COSMO-002 Hubble tension | A / 2500 / open | Plausible, but this is an observational question. A PR cannot "solve" it with the platform's verification tiers | Yes, balanced (SH0ES vs CCHP) | Honestly framed as a decision problem | Correct (Planck 2018, Riess 2022, Freedman 2021/2024, Di Valentino) | OK; consider an explicit note on what would count as a solution |
| 2 | OU-COSMO-007 trans-Planckian problem | B / 400 / partially-resolved | Yes | Yes | Reasonable | Correct (Martin–Brandenberger, Bedroya–Vafa) | OK |
| 3 | OU-GAUGE-014 anomaly-free U(1)′ enumeration | D / 100 / partially-resolved | Yes | Yes | Correct (Σz=0, Σz³=0 for pure U(1)) | Correct (Costa–Dobrescu–Fox; Allanach–Gripaios–Tooby-Smith) | OK |
| 4 | OU-GEO-008 Sen's conjecture | B / 700 / partially-resolved | Yes | Mostly. It mentions existence of middle-degree classes for all k but does not cite Segal–Selby (1996) | Correct (dim 4k−4, middle degree 2k−2, gcd condition) | Correct, but missing Segal–Selby | Minor: add reference |
| 5 | OU-GR-009 BKL conjecture | A / 6000 / partially-resolved | Yes | Yes. The quiescent vs oscillatory distinction is accurate | Appropriately schematic | Correct (Andersson–Rendall, Rodnianski–Speck, Fournodavlos–Luk, Heinzle–Uggla) | OK |
| 6 | OU-GR-027 Hawking area bound | C / 30 / established | Yes | Yes | Correct (A=8πM r₊ ≤ 16πM², so M_f² ≥ M₁²+M₂²; max 1−1/√2 at equal masses) | Correct (Hawking PRL 26, 1344) | OK |
| 7 | OU-GR-030 AdS turbulent instability | D / 150 / partially-resolved | Yes | Yes | Reasonable | Correct (Bizoń–Rostworowski, Moschidis) | OK |
| 8 | OU-GR-033 Mixmaster numerics | D / 100 / open | Yes | Yes | BKL map correct | Correct | OK |
| 9 | OU-QFT-005 O(N) σ-model mass gap | A / 2500 / open | Yes | Yes. It notes the Patrascioiu–Seiler dissent | Correct, including the asymptotic-freedom form of m(β) | Correct | OK |
| 10 | OU-QFT-007 3D Yang–Mills construction | B / 900 / partially-resolved | Yes | Yes (CCHS 2022 local-in-time Langevin; Balaban) | Reasonable | Correct | OK |
| 11 | OU-QFT-011 6D a-theorem | B / 600 / open | Yes | **Partly inaccurate.** It says the 6d dilaton amplitude "vanishes in the forward limit". Elvang et al. find that the a-anomaly enters at order s³, where the forward dispersion argument gives no positivity. The supersymmetric results (Córdova–Dumitrescu–Intriligator 2015) are mentioned but the cited paper is a different one (1912.13475) | Correct definition | Mostly correct | **Fix the status wording** |
| 12 | OU-QFT-018 CPT theorem (Wightman) | C / 90 / established | Yes | Yes | Correct (Jost) | Wightman 1956, Haag. Fine | OK |
| 13 | OU-QFT-024 Radzikowski theorem | C / 80 / established | Yes | Yes | Correct microlocal spectrum condition | Correct | OK |
| 14 | OU-QFT-030 anharmonic oscillator large order | D / 80 / established | Yes | Yes | Coefficients 1/2, 3/4, −21/8, 333/16 and the Bender–Wu asymptotic √(6/π³)3ⁿΓ(n+½) are correct for this normalisation | Correct | OK |
| 15 | OU-QG-005 Reuter fixed point | A / 5000 / partially-resolved | Yes | Yes, includes the critiques (Donoghue; Bonanno et al.) | Reasonable | Correct | OK |
| 16 | OU-QG-010 LQC bounce | E / 10 / established | Yes. It is labelled "within the effective description" | Yes | ρ_c = √3/(32π²γ³G²ħ) and the Ḣ formula check out | Correct (APS 2006, Ashtekar–Singh 2011) | OK |
| 17 | OU-QG-014 CDT continuum limit | A / 2500 / open | Yes | Yes | Reasonable | Correct | OK |
| 18 | OU-QG-016 CDT spectral dimension | D / 200 / partially-resolved | Yes | Yes (4.02±0.1, 1.80±0.25 match AJL 2005) | Correct | Correct | OK |
| 19 | OU-QG-018 causal-set dynamics | A / 3000 / open | Yes | Yes | Reasonable | Correct (Rideout–Sorkin, Loomis–Carlip, Surya) | OK |
| 20 | OU-QG-036 background independence | F / 0 / speculative | Yes. Correctly marked speculative | Yes | None (appropriate) | Correct (Giulini, LOST) | OK |
| 21 | OU-QG-042 COW phase shift | C / 20 / established | Yes | Yes | Formula correct | Correct | OK |
| 22 | OU-STR-006 de Sitter vacua | A / 5000 / open | Yes | Yes, explicitly "contested". Could add McAllister et al. 2024 candidate dS vacua | Reasonable | Correct (KKLT, LVS, DKMM, Gao–Hebecker–Junghans, swampland) | OK (could update) |
| 23 | OU-STR-011 numerical CY metrics | D / 200 / partially-resolved | Yes | Yes | Reasonable | Correct (Headrick–Wiseman, Donaldson, Douglas et al.) | OK |
| 24 | OU-XT-003 Kontsevich–Segal to AQFT | B / 600 / open | Yes | Yes (appropriately hedged) | Reasonable | Correct (KS 2021, Witten 2021, BFV) | OK |
| 25 | OU-XT-009 6D anomaly H−V+29T=273 | C / 40 / established | Yes | Yes | Coefficients and chiralities give 273−29T+V−H=0 correctly | Correct (Alvarez-Gaumé–Witten, Taylor TASI) | OK |

None of the 25 is a resolved problem marked as open, and none presents a speculative item as established.

## Acceptance criteria

| Criterion | Result | Evidence |
|---|---|---|
| Org exists | **met** | `gh api orgs/openunification`: type Organization, created 2026-11-30T03:34Z |
| Public repo | **met** | `private:false, visibility:public` |
| Site live over HTTPS | **met** | All main pages and the API return 200; http returns a 301 to https; `https_enforced:true` |
| Auto deploy works | **partially met** | The deploy workflow succeeded via `workflow_dispatch` (run 46350620391). The only push-triggered run failed before Pages was enabled (46350553844). The next merge to `main` should be checked |
| ~250 records or documented shortfall | **met** | 252 records (validator). Per-category counts differ slightly from the taxonomy targets (GAUGE 29/30, QFT 34/35, QG 38/40; QF 13/10, XT 11/10, GR 37/35) |
| Unreviewed marked | **met** | 251 of 252 `candidate`. A banner appears on each page, plus a notice on the index and home page |
| Filters work | **met (static check)** | `problems.js` filters on data attributes for 6 facets plus search, and `?formal=statement` links work. Not exercised in a real browser |
| Graph works | **met (static check)** | `api/graph.json` is served. `graph.js` filters and focuses; the build test passes. Not exercised in a real browser |
| Problem pages render | **met** | e.g. `/problems/OU-QG-001/` returns 200 (11 KB); `npm test` checks every page |
| External agent can retrieve a problem | **met** | `curl …/api/problems/OU-GR-901.json` returns the full record. `api/problems.json` and `AGENTS.md` are served |
| Verification accepts valid / rejects invalid | **NOT met** | Test suite 13/13 and PR #2 pass and #5 fails as intended, but **C1 means invalid proofs are accepted**. Tier-1 also is not a required check (M1) |
| Ledger/leaderboard update | **met with caveats** | `npm test` 8/8 passes (including the ledger tests). Rounding and reversal flaws M5–M7 |
| No secrets exposed | **met** | No tokens, keys or personal e-mails in the tree; noreply commit e-mails; secret scanning and push protection on |
| Untrusted submissions cannot compromise trusted workflows | **met for secrets and deploy; not met for verdict integrity** | No write token or secrets reach PR code, and deploy runs only from `main`. But untrusted PRs can obtain false PASS verdicts (C1, M8) and get past the field guard (H1) |
| Docs sufficient for an independent contributor | **met with caveats** | Following AGENTS.md step by step works: `ou list`, `ou show`, `ou new`, `ou check`, then a PR. Some security statements are inaccurate (L7), and `ou new --tier 1` on a problem without `lean_decl` writes `import undefined.undefined` |

## Commands run (for reproduction)

```
python tests/lean/run_cases.py                       # 13 correct, 0 wrong
npm test                                             # 8 pass
node tools/validate.mjs                              # OK, 252 problems
python verification/lean/check_submission.py <tmp>   # C1 variants -> passed: true
gh api repos/openunification/open-unification/branches/main/protection
gh pr checks 5 / 6 ; gh run view 46351279666 --log  # M1, M2
curl -s https://openunification.github.io/open-unification/api/stats.json
```

Scratch artifacts (outside the repo):
`C:\Users\micha\AppData\Local\Temp\claude\34c52445508248ae\7a9443a1-20b6-4176-8d1e-cd9973cd58c2\scratchpad\`
(`lean\` attack submissions, `fix\check_fixed.py` patched checker, `ledgertest\` and `mkledger.mjs` ledger scenarios).

---

## Remediation (coordinator A0, 2026-11-30)

The findings above are left exactly as the independent auditor wrote them. The fixes are in PR #6. Each one has a
regression test that fails on the pre-fix code.

| ID | Fix | Evidence |
|---|---|---|
| C1 | `Check.lean` now imports the trusted statement module next to `Candidate`. A redefinition under any spelling collides at import. The lint also rejects declarations named `OpenUnification…` and `«OpenUnification`. | `tests/lean/cases.json`: `hijack-{qualified-def,root-def,abbrev,guillemets}`, each **also run with the lint disabled** (`-nolint`). 23/23 cases pass. |
| H1 | Every JSON file is rejected if it has duplicate keys (`tools/lib/data.mjs:findDuplicateKey`). Guard compares **parsed** base and head JSON through the API for `id, category, points, review_status, literature_verified, lean_decl`. | `tests/js` "audit H1" |
| M1 | New always-running `verification verdict` job in `verify.yml`, added to the required checks. | branch protection |
| M2 | Guard identifies maintainers from base-branch `governance/maintainers.json`, not from `author_association`. Dependabot is allowed only on dependency manifests and workflow pins. | `guard.yml` |
| M3 | Guard fails closed at ≥2900 changed files and no longer depends on `.patch`. | `guard.yml` |
| M4 | Not fully fixable on GitHub; documented as a residual risk. Mitigated by guard + code-owner review. | `docs/SECURITY_MODEL.md` |
| M5 | Largest-remainder allocation (`tools/lib/ledger.mjs:allocate`). Duplicate recipients and non-positive shares are rejected. | `tests/js` "audit M5" |
| M6 | A reversal must mirror its award's recipients, shares, submission, problem, type and demonstration flag. | `tests/js` "audit M6/M7/L2/L6" |
| M7 | Unknown types and non-positive awards are rejected. `major-breakthrough` is allowed only on class A, with a hard cap. | same |
| M8 | Untrusted derivations run as the unprivileged `ouexec` user in `unshare --net`. The docstring is corrected. | `verify.yml`, `run_derivation.py` |
| L1 | `ledger/HEAD` anchor checked by the validator. CI checks that `ledger.jsonl` is append-only against base. | `ci.yml`, `tests/js` |
| L2 | Self-approval is rejected except for labelled demonstrations. | `tests/js` |
| L3 | Protected directories are deleted before being restored from base. | `verify.yml` |
| L4 | The checker requires a plain `*.lean` artifact name. | case `artifact-path-traversal` |
| L5 | `#reduce` and `#guard` are forbidden. | case `compile-time-reduce` |
| L6 | The ledger demonstration flag and problem are cross-checked with the manifest. A reversal must follow its award. | `tests/js` |
| L7 | AGENTS.md, SECURITY_MODEL.md, lakefile.toml and run_derivation.py corrected. | diff |
| L8 | `major-breakthrough` is mapped to research on the results page. | `site/build.mjs` |
| L9 | OU-GR-901 is returned to `candidate` until a maintainer checks it. | record history |
| L10 | OU-QFT-011 status rewritten, and the 1506.03807 reference added (arXiv-verified). OU-GEO-008 gets Segal–Selby, doi:10.1007/BF02099547 (Crossref-verified). | record history |
| info | Push-triggered deploy: the first push ran before Pages was enabled. The next merge to `main` exercises it. | — |

Still open: `lean4checker` replay of accepted proofs, planned before any award above 100 points.
