# Workstreams, acceptance criteria and status

Living document, maintained by the coordinator (A0). Dates are UTC. "Implemented" means the code exists.
"Tested" means an automated or recorded test exercised it.

| ID | Workstream | Objective | Acceptance criteria | Status (2026-11-29) |
|---|---|---|---|---|
| A0 | Coordination and architecture | Monorepo, data model, architecture | schema + validator + docs | **Done.** docs/ARCHITECTURE.md |
| A1 | Mathematical GR and cosmology research | GR and COSMO records | ≈35 GR + ≈20 COSMO, references verified | **Done.** 37 GR (incl. benchmark 901), 20 COSMO after merges. Parallel agent. |
| A2 | Quantum gravity and foundations research | QG and QF records | ≈40 QG + ≈10 QF | **Done.** 38 QG, 13 QF after merges. Parallel agent. |
| A3 | QFT, gauge and particle physics research | QFT, XT and GAUGE records | ≈35 + ≈10 + ≈30 | **Done.** 34 QFT, 11 XT, 29 GAUGE. Two parallel agents (A3a, A3b). |
| A4 | Geometry and topology research | GEO records | ≈25 | **Done.** 25 GEO (agent shared with A3b). |
| A5 | Quantum information, holography and black holes research | BHQI and STR records | ≈25 + ≈20 | **Done.** 25 BHQI, 20 STR. Parallel agent. |
| A6 | Verification and literature audit | Provenance check, duplicate removal | every arXiv id resolves; duplicates merged | **Done (automated part).** 473 arXiv ids resolved, and agents checked titles by hand. 9 cross-workstream duplicates merged (governance/retired-ids.json). **Human expert audit outstanding:** all AI-curated records remain `candidate`. |
| A7 | Website and UX | Static site with all required pages | every page renders; filters, graph, leaderboard | **Done.** site/build.mjs. Tested by tests/js. |
| A8 | GitHub infrastructure | Organization, repo, templates, protection | repo live, protections on | See WORKSTREAMS log below. |
| A9 | Lean verification | Pinned environment, checker, trusted statements | valid proof accepted, attacks rejected | **Done.** 23/23 adversarial cases correct, including the audit C1 hijack variants with the lint disabled. 5 trusted statements, each audit-proved privately. |
| A10 | Security and integrity | Threat model, guard, ledger integrity | tests for tampering, XSS, double counting | **Done.** docs/SECURITY_MODEL.md. tests/js, tests/lean. |
| A11 | Deployment and release | Pages deployment, HTTPS | site live over HTTPS, auto-deploy | **Done.** Live over HTTPS, and push-triggered deploys succeed (merges of #1, #2 and #6). |
| A12 | Independent audit | Pre-launch audit | docs/AUDIT.md | **Done.** Independent audit found 1 critical, 1 high, 8 medium and 10 low issues. All are fixed with regression tests except M4 (a documented residual risk); see the remediation table. |

Agents were used only where the work parallelizes (literature curation by area). All other workstreams were done
by the coordinator directly.

## Log

- 2026-11-29: GitHub CLI installed. Authenticated as the founding maintainer. Organization `openunification` created by
  the founding maintainer in the browser (GitHub requires this step).
- 2026-11-29: Lean v4.36.0 + Mathlib v4.36.0 environment built locally. Adversarial suite 13/13.
- 2026-11-29: Five curation agents produced 270 records (261 after an in-flight merge). Integration pass merged 9
  duplicates, giving 252 records, and added 36 cross-category soft links.
- 2026-11-29: Attribution correction. History entries made by AI tooling are now labelled "maintainer tooling (AI, at
  the direction of @mjg397)" rather than as the maintainer's personal actions.
- 2026-11-29: End-to-end demonstration. PR #2 (Lean proof of the class-E benchmark OU-GR-901, labelled DEMONSTRATION)
  passed the CI kernel check and was merged by the maintainer. PR #5 (weakened statement) was rejected by CI as expected.
- 2026-11-30: Independent pre-launch audit (docs/AUDIT.md). Remediation in PR #7. Found and fixed a CI break caused by
  the mpmath 1.4.1 Dependabot bump, which is incompatible with sympy 1.13.3.

## Known blockers and items needing a human

1. **Expert review** of the 251 candidate records (M2 milestone). Outreach drafts are in docs/outreach. Nothing has been sent.
2. **Numerical values quoted from memory** that the curators flagged for checking: OU-STR-012 (level-truncation
   ratios), OU-STR-015 (BFSS coefficient), OU-BHQI-021 (SYK ground-state entropy), OU-COSMO-014 (reconstructed
   Weinberg no-go statement).
3. **Second maintainer**: until one exists, the founding maintainer cannot accept their own non-demonstration
   submissions (GOVERNANCE.md).
4. **Demonstration ledger entry**: after PR #7 merges, record the labelled demonstration award for PR #2 in a ledger PR
   (excluded from rankings).
5. **lean4checker replay** of accepted proofs, before any award above 100 points.
