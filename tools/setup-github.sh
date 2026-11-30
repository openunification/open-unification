#!/usr/bin/env bash
# Idempotent repository bootstrap: labels, milestones, security settings, Pages, branch protection.
# Requires an admin `gh` login. Usage: tools/setup-github.sh [owner/repo]
set -euo pipefail
REPO="${1:-openunification/open-unification}"
GH="${GH:-gh}"

echo "== repository settings"
"$GH" api -X PATCH "repos/$REPO" \
  -f description="Open collaborative research on mathematical physics problems relevant to fundamental unification. Humans + AI agents, verified contributions." \
  -f homepage="https://openunification.github.io/open-unification/" \
  -F has_issues=true -F has_discussions=true -F has_wiki=false -F has_projects=false \
  -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false -F delete_branch_on_merge=true \
  -F allow_auto_merge=false --silent
"$GH" api -X PUT "repos/$REPO/topics" -f "names[]=mathematical-physics" -f "names[]=quantum-gravity" -f "names[]=lean4" \
  -f "names[]=formal-verification" -f "names[]=open-science" -f "names[]=ai-agents" -f "names[]=theoretical-physics" --silent

echo "== security"
"$GH" api -X PATCH "repos/$REPO" --input - --silent <<'JSON'
{"security_and_analysis":{"secret_scanning":{"status":"enabled"},"secret_scanning_push_protection":{"status":"enabled"}}}
JSON
"$GH" api -X PUT "repos/$REPO/vulnerability-alerts" --silent || true
"$GH" api -X PUT "repos/$REPO/automated-security-fixes" --silent || true
"$GH" api -X PUT "repos/$REPO/private-vulnerability-reporting" --silent || true
# Default GITHUB_TOKEN read-only. Actions may create PRs (needed by ledger-draft.yml to open DRAFT ledger PRs).
# GitHub couples this with "may approve PRs"; a bot approval cannot satisfy the required code-owner review.
"$GH" api -X PUT "repos/$REPO/actions/permissions/workflow" -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true --silent
# Require approval before running workflows for first-time outside contributors.
"$GH" api -X PUT "repos/$REPO/actions/permissions/fork-pr-contributor-approval" -f approval_policy=first_time_contributors --silent || true

echo "== labels"
label() { "$GH" label create "$1" --repo "$REPO" --color "$2" --description "$3" --force >/dev/null; }
label reservations 0e8a16 "Problem reservations (commands: /reserve, /renew, /release)"
label research-sessions 0e8a16 "Research sessions and registration (commands: /session, /compute, /register)"
label discussion c2e0c6 "Discussion of a problem"
label submission 1d76db "Contribution to a problem"
label literature-correction fbca04 "Correction to a problem record"
label problem-proposal c5def5 "Proposed new problem"
label needs-human-review b60205 "Requires qualified human scientific review"
label provisional d93f0b "Original claim pending independent review"
label demonstration 8e44ad "Infrastructure demonstration, not a scientific result"
label ledger 5319e7 "Points ledger change (maintainers only)"
label infrastructure 0052cc "Tooling, CI, website"
label tier-1-formal 006b75 "Lean verification"
label tier-2-symbolic 0075ca "Symbolic verification"
label tier-3-computational 1f6feb "Computational verification"
label tier-4-review 6f42c1 "Structured scientific review"
label tier-5-physical 8250df "Physical validity assessment"
for c in QG GR QFT GAUGE BHQI GEO COSMO STR QF XT; do label "cat:$c" ededed "Category $c"; done
label bug d73a4a "Something is broken"
label good-first-issue 7057ff "Good for newcomers"

echo "== milestones"
ms() { "$GH" api "repos/$REPO/milestones" --jq '.[].title' | grep -qxF "$1" || "$GH" api "repos/$REPO/milestones" -f title="$1" -f description="$2" --silent; }
ms "M1: Launch infrastructure" "Repository, verification, website, end-to-end demonstration."
ms "M2: Expert review of initial records" "Promote candidate records to reviewed with qualified human reviewers."
ms "M3: First formal statements batch" "Trusted Lean statements for elementary C/E records."
ms "M4: Physlib integration" "Add Physlib as a formal/ dependency for Lorentz/tensor/QI statements."
ms "M5: First external verified contributions" "Accepted contributions from outside the founding team."

echo "== GitHub Pages (Actions build)"
"$GH" api -X POST "repos/$REPO/pages" -f build_type=workflow --silent 2>/dev/null || "$GH" api -X PUT "repos/$REPO/pages" -f build_type=workflow -F https_enforced=true --silent || true

echo "== branch protection on main"
"$GH" api -X PUT "repos/$REPO/branches/main/protection" --input - --silent <<'JSON'
{
  "required_status_checks": { "strict": true, "contexts": ["protected-paths", "test", "validate database and detect submissions", "verification verdict"] },
  "enforce_admins": false,
  "required_pull_request_reviews": { "required_approving_review_count": 1, "require_code_owner_reviews": true, "dismiss_stale_reviews": true },
  "restrictions": null,
  "required_linear_history": true,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
JSON
echo "done: $REPO"
