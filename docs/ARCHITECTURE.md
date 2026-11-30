# Architecture

```
GitHub repository (source of truth)
├── problems/*.json ──┐                ┌─> site/dist/ (HTML + /api/*.json) ──> GitHub Pages (HTTPS)
├── graph/branches.json├─ site/build.mjs┤
├── ledger/ledger.jsonl┘                └─> sitemap.xml, AGENTS.md, join.txt
├── submissions/  <── contributor PRs (untrusted)
├── formal/ (Lean 4.36 + Mathlib v4.36.0, trusted statements)
└── verification/ (Lean checker, symbolic runner)

PR ──> guard (pull_request_target, API only) ─┐
   ──> verify (pull_request, read-only) ──────┼─> required checks ─> maintainer review ─> merge
   ──> ci (pull_request, read-only) ──────────┘
merge ─> maintainer runs `ou accept` ─> ledger PR ─> merge ─> deploy (push to main) ─> Pages
```

## Choices

- **Static site, no backend.** A zero-dependency Node generator (`site/build.mjs`) builds about 270 pages in under a
  second. No database, no authentication server, no cost. GitHub identities provide attribution. Astro and Next.js
  were considered. A framework would add hundreds of transitive dependencies to the trusted deployment path, which we
  avoid for security. KaTeX is the only vendored runtime asset.
- **Monorepo.** Data, verifier and site change together. Splitting them would complicate the rule that the verifier
  comes from the base branch. The Lean project is self-contained in `formal/` and could be split out later.
- **JSON records**, one per file, so PRs review cleanly, with a JSON Schema in `schema/` and a dependency-free
  validator.
- **Hash-chained JSONL ledger**, append-only, so that history is auditable with `git log` and the chain.
- **Lean pin**, matching Physlib's toolchain (v4.36.0), so that Physlib can be added as a dependency when its
  definitions are needed.

## Data flow for statistics

Every number on the website comes from `site/build.mjs` reading `problems/`, `submissions/` and `ledger/` at
build time. The code contains no hard-coded counts. `tests/js/integrity.test.mjs` checks that the API count equals
the number of record files and that demonstration entries are excluded.
