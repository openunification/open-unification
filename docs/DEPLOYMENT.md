# Deployment and operations

## Hosting

GitHub Pages, deployed by `.github/workflows/deploy.yml` on every push to `main`. The URL is
https://openunification.github.io/open-unification/ and HTTPS is enforced. Cost: none.

## Local development

```bash
npm ci                      # installs pinned KaTeX only
node tools/validate.mjs     # validate database
npm test                    # integration tests
node site/build.mjs         # build to site/dist
node site/serve.mjs         # preview at http://localhost:8080/open-unification/
cd formal && lake exe cache get && lake build && cd ..
python tests/lean/run_cases.py           # adversarial verifier suite
python tests/symbolic/run_fixtures.py
```

## Maintainer runbook: accepting a submission

1. Check that the PR has passed `guard`, `ci` and `verify`. Review scope, attribution, AI disclosure and novelty. For
   tier 4–5 and A/B claims, obtain the required reviews (SCIENTIFIC_REVIEW.md).
2. Merge the submission PR.
3. `git switch -c ledger/<id> origin/main`
4. `node tools/ou.mjs accept submissions/<ID>/<dir> --points N --by <you> --pr <PR> --evidence "<verify run URL>"`
5. Commit `ledger/ledger.jsonl`, open a PR, have CI pass, and merge. The site redeploys automatically.
6. To reverse an award: `node tools/ou.mjs reverse <seq> --by <you> --note "<reason>"`, through a PR in the same way.

## Repository bootstrap

`tools/setup-github.sh` (idempotent) creates labels, milestones and Discussions categories, and applies branch
protection, security settings and Pages configuration with `gh api`. It needs an admin `gh` login with the `repo`,
`workflow` and `admin:org` scopes.

## Custom domain (optional, not purchased)

If a domain is wanted later, candidates to check are `openunification.org` and `open-unification.org`. Register one
with any registrar (about USD 10–20 per year), add a `CNAME` record pointing to `openunification.github.io`, set the
domain under Settings → Pages, and set `SITE_ORIGIN`/`SITE_BASE` in `deploy.yml`. **Nothing has been purchased.**
