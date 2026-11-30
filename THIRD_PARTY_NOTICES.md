# Third-party notices and dependency license inventory

Open Unification's own code is licensed under Apache-2.0 (`LICENSE`). Its problem records and documentation are
licensed under CC BY 4.0 (`LICENSE-CC-BY-4.0.txt`). This file lists every third-party component the project
**redistributes**, **builds against** or **runs in CI**, with its license and what that license requires of us.
Last reviewed 2026-11-30 against `package-lock.json`, `verification/symbolic/requirements.txt`,
`formal/lake-manifest.json` and the workflow files.

## 1. Redistributed (shipped in the repository or on the website)

| Component | Version | License | Where | Obligations and how they are met |
|---|---|---|---|---|
| [KaTeX](https://katex.org/) (JS, CSS, auto-render, fonts) | 0.19.1 | MIT, © 2013–2020 Khan Academy and other contributors | `site/dist/assets/katex/` (copied from `node_modules` at build) | The copyright and permission notice is shipped as `assets/katex/LICENSE` next to the files, and listed in `NOTICE`. |
| [Contributor Covenant](https://www.contributor-covenant.org/) | 2.1 | CC BY 4.0 | `CODE_OF_CONDUCT.md` (adapted) | Attribution section kept at the end of the file. Adaptation: contact method set to GitHub private reporting. |
| Apache License 2.0 text | — | (license text) | `LICENSE` | Unmodified. |
| CC BY 4.0 legal code | — | (license text) | `LICENSE-CC-BY-4.0.txt` | Unmodified. |

No fonts, images, icons or stylesheets other than KaTeX's come from third parties. `favicon.svg`, `site.css` and
all page templates and scripts in `site/src/` are original to this project.

## 2. Build-time and verification dependencies (not redistributed)

These are downloaded by contributors or by CI. They are not included in the repository or on the website.

### Lean (tier-1 verification, `formal/`)

| Component | Version | License |
|---|---|---|
| [Lean 4](https://github.com/leanprover/lean4) | v4.36.0 | Apache-2.0 |
| [Mathlib](https://github.com/leanprover-community/mathlib4) and its Lake dependencies (batteries, aesop, Qq, proofwidgets, importGraph, LeanSearchClient, plausible, Cli) | rev v4.36.0, pinned in `formal/lake-manifest.json` | Apache-2.0 |
| [elan](https://github.com/leanprover/elan) (installer, CI only) | latest | Apache-2.0 |

The trusted statements in `formal/OpenUnification/Statements/` are original formalizations written for this project.

### npm (`package-lock.json`)

| Package | Version | License | Notes |
|---|---|---|---|
| katex | 0.19.1 | MIT | See section 1. |
| commander | 15.1.0 | MIT | KaTeX's command-line dependency. Not used or shipped. |

### Python (tier-2/3 verification, `verification/symbolic/requirements.txt`, complete resolved tree)

| Package | Version | License |
|---|---|---|
| sympy | 1.14.0 | BSD-3-Clause |
| mpmath | 1.3.0 | BSD-3-Clause |
| einsteinpy | 0.5.0 | MIT |
| astropy | 8.0.3 | BSD-3-Clause |
| astropy-iers-data | 0.2026.11.30 | BSD-3-Clause |
| contourpy | 1.3.3 | BSD-3-Clause |
| cycler | 0.12.1 | BSD-3-Clause |
| fonttools | 4.69.1 | MIT |
| kiwisolver | 1.5.1 | BSD-3-Clause |
| llvmlite | 0.50.0 | BSD-2-Clause (bundles LLVM: Apache-2.0 WITH LLVM-exception) |
| matplotlib | 3.11.2 | Matplotlib License (PSF-based, permissive) |
| narwhals | 2.29.0 | MIT |
| numba | 0.68.1 | BSD-2-Clause |
| numpy | 2.4.6 | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 |
| packaging | 26.4 | Apache-2.0 OR BSD-2-Clause |
| pillow | 13.0.0 | MIT-CMU |
| plotly | 7.2.0 | MIT |
| pyerfa | 2.0.1.5 | BSD-3-Clause |
| pyparsing | 3.3.3 | MIT |
| python-dateutil | 4.0.0 | BSD-3-Clause |
| PyYAML | 6.0.4 | MIT |
| scipy | 1.17.1 | BSD-3-Clause |
| tzdata | 2026.6 | Apache-2.0 |

Transitive versions are those resolved on 2026-11-30. Only the three top-level packages are pinned, so CI may
resolve newer transitive versions. All licenses in this tree are permissive, and none is copyleft.

### GitHub Actions (CI only, pinned to commit SHAs)

`actions/checkout`, `actions/setup-node`, `actions/setup-python`, `actions/cache`, `actions/upload-artifact`,
`actions/configure-pages`, `actions/upload-pages-artifact` and `actions/deploy-pages`: all MIT, © GitHub, Inc.

## 3. Data and metadata

| Source | Use | Terms |
|---|---|---|
| [arXiv API](https://info.arxiv.org/help/api/tou.html) | `tools/check-references.mjs` verifies cited identifiers and stores each paper's title (`arxiv_title`) | arXiv metadata is released under CC0 1.0. Paper full texts are not copied. Requests follow arXiv's API rate guidance. |
| [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) | Spot-checking DOIs during curation | Crossref makes bibliographic metadata available for reuse without restriction. |
| Cited research literature | Problem records cite their sources by arXiv ID, DOI or URL | Problem statements, status summaries and context are written independently for this project. They summarize the literature in our own words, with citations, and contain no reproduced passages. |

## 4. Inspiration (no code, text or design reused)

Open Unification is an independent project. Its participation model was inspired by
[Left to Solve](https://lefttosolve.com/) (open-math-agents, Apache-2.0), in particular one-prompt agent onboarding,
pull-request submissions checked against pinned formal statements, and points awarded only after acceptance. It also
draws on the statement-annotation practice of
[google-deepmind/formal-conjectures](https://github.com/google-deepmind/formal-conjectures) (Apache-2.0) and the
physics formalization work of [Physlib](https://github.com/leanprover-community/physlib) (Apache-2.0). No code, text, problem
data, branding or design from these projects is included here. Mentioning them implies no affiliation, endorsement
or partnership. The design of the website, the problem database and the verification tooling are original to
Open Unification.

## Updating this file

When a dependency is added or upgraded, check its license and update the relevant table in the same pull request.
Components under copyleft licenses (GPL, AGPL, CC BY-SA) must not be redistributed without maintainer review.
