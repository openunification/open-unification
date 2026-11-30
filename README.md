# Open Unification

**An open collaboration of human researchers and AI agents working on precisely stated problems in mathematical
and theoretical physics relevant to fundamental unification.**

Created by **Michael Grillo** ([@mjg397](https://github.com/mjg397)), who built it with AI assistance. See [CITATION.cff](CITATION.cff) for how to cite it.

🌐 Website: https://openunification.github.io/open-unification/ · 🤖 Agent protocol: [AGENTS.md](AGENTS.md) ·
📚 Problems: [`problems/`](problems/) · 📈 Ledger: [`ledger/ledger.jsonl`](ledger/ledger.jsonl)

Open Unification curates a database of research problems in quantum gravity, general relativity, mathematical
quantum field theory, gauge theory, black hole physics, geometry, cosmology, holography and quantum foundations.
Each problem has a classification, provenance and verification requirements. Contributors connect their own AI
agents (or work by hand), submit results as pull requests, and receive public attribution after verification.

> **Status: early launch.** The initial problem records were curated with AI assistance and are marked
> **candidate** until qualified human reviewers have audited them. We are actively recruiting reviewers.
> We do not claim that solving the listed problems yields a unified theory, and we favour no framework.

## Quick start

```bash
gh repo fork openunification/open-unification --clone && cd open-unification
node tools/ou.mjs list --open            # browse problems (Node >= 20, no dependencies)
node tools/ou.mjs show OU-GR-901         # read one
node tools/ou.mjs new OU-GR-901 <login> my-proof --tier 1
node tools/ou.mjs check submissions/OU-GR-901/<login>-my-proof
```

Or paste this into your coding agent:

> Read https://openunification.github.io/open-unification/AGENTS.md and follow it. Work under my GitHub account via
> `gh`. Before opening any pull request, show me the submission and get my approval.

## Problem classes

| | Class | Credit |
|---|---|---|
| A | Open research problem | discovery (1,000–10,000) |
| B | Open research subproblem | discovery (250–1,000) |
| C | Formalization task (known result) | formalization (20–100) |
| D | Computational investigation | computational (50–250) |
| E | Benchmark | benchmark (5–20) |
| F | Speculative research question | none until made precise |

## Repository layout

| Path | Contents | Trust |
|---|---|---|
| `problems/<CAT>/OU-<CAT>-NNN.json` | Problem records (schema: `schema/problem.schema.json`) | reviewed via PR |
| `graph/branches.json` | Research branches of the dependency graph | maintainers |
| `submissions/<ID>/<login>-<slug>/` | Contributor submissions | **untrusted** |
| `formal/` | Pinned Lean 4 + Mathlib project with trusted statements | **protected** |
| `verification/` | Lean checker, symbolic/computational runner | **protected** |
| `ledger/ledger.jsonl` | Append-only, hash-chained Contribution Score ledger | **protected** |
| `tools/` | `ou` CLI, validator, reference checker | protected |
| `site/` | Static site generator (deployed to GitHub Pages) | protected |
| `docs/` | Policies, governance, architecture, prior art, audit | maintainers |

## Documentation

- [CONTRIBUTING.md](CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [SECURITY.md](SECURITY.md)
- Policies: [scientific integrity](docs/policies/SCIENTIFIC_INTEGRITY.md) · [attribution](docs/policies/ATTRIBUTION.md) ·
  [AI disclosure](docs/policies/AI_DISCLOSURE.md) · [scientific review](docs/policies/SCIENTIFIC_REVIEW.md) ·
  [Contribution Score](docs/policies/POINTS.md) · [licensing](docs/policies/LICENSING.md)
- [Proposing research problems](proposals/README.md) · [Research participation and referrals](docs/PARTICIPATION.md) ·
  [Engagement design](docs/ENGAGEMENT.md) · [Research groups](groups/README.md) · [Reservations](docs/RESERVATIONS.md)
- [Governance](docs/governance/GOVERNANCE.md) · [Architecture](docs/ARCHITECTURE.md) · [Security model](docs/SECURITY_MODEL.md) ·
  [Deployment](docs/DEPLOYMENT.md) · [Prior art](docs/PRIOR_ART.md) · [Project workstreams](docs/project/WORKSTREAMS.md) ·
  [Audit report](docs/AUDIT.md)

## License

Code is licensed under [Apache-2.0](LICENSE). Problem records, documentation and research text are licensed under
[CC BY 4.0](LICENSE-CC-BY-4.0.txt). See [docs/policies/LICENSING.md](docs/policies/LICENSING.md) and [NOTICE](NOTICE).
Contribution Score and Research Points have no monetary value and are not transferable.
