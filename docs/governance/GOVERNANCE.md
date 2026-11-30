# Governance

## Principles

Open process, public decisions, separation of powers between running the project and judging science, and
honest attribution. All policy changes happen through public pull requests or discussions.

## Roles

| Role | Who | Responsibilities | Powers |
|---|---|---|---|
| **Creator, founding maintainer / organizer** | Michael Grillo (@mjg397) | Project direction, infrastructure, final say on policy until the advisory board exists | Admin of the GitHub organization; approves maintainers |
| **Maintainers** | listed in `governance/maintainers.json` | Triage, merge, accept submissions, record ledger entries, steward trusted Lean statements | Write access; approve ledger PRs |
| **Scientific reviewers** | listed in `governance/maintainers.json → scientific_reviewers`, per research area | Statement audits, tier 4–5 reviews, promoting candidate records | Their recommendation is needed for `reviewed`/`confirmed` records and for accepting A/B claims |
| **Advisors** | `advisors` | Advise on research directions, standards and collaborations | Advisory |
| **Contributors** | anyone | Submissions, corrections, reviews | — |

Organizational roles confer **no authorship** of scientific results. See [ATTRIBUTION.md](../policies/ATTRIBUTION.md).

## Decision-making

- Routine decisions (merging submissions, accepting results): one maintainer, plus the reviewer recommendations the
  review policy requires. A maintainer may not accept their own submission. A second maintainer must do it, or, while
  only one maintainer exists, the submission must be a labelled demonstration or wait.
- Changes to verification rules, trusted statements, point schedules or policies: a public PR open for at least 7 days,
  approved by a maintainer, and by a reviewer in the relevant area where one exists.
- Disputes about attribution or acceptance: a public discussion. A maintainer decides and records the reasons. Once an
  advisory board exists, contributors can appeal to it.

## Growth path

1. **Launch (now):** one founding maintainer, AI-assisted curation, all records candidates.
2. **First reviewers:** recruit at least one qualified reviewer per major area. Begin promoting records.
3. **Maintainer team:** at least three maintainers. Two-maintainer approval for protected paths.
4. **Advisory board:** at least five researchers from different institutions and frameworks. Publish a charter.
   Consider moving to a fiscal sponsor if the project needs funds. None are needed now.

## Recruiting reviewers and advisors

We invite researchers in mathematical physics, theoretical physics and formal mathematics (faculty, postdocs and
advanced graduate students) to:
- audit candidate problem records in their area (each audit is credited as a `review` contribution);
- review trusted Lean statements;
- serve as area reviewers for tier 4–5 submissions.

To volunteer, open a discussion titled "Reviewer: <area>" (General category) with a public profile (homepage, ORCID or
arXiv author page). Maintainers verify the profile before listing anyone. Reviewer listings show only the name and
affiliation that the reviewer chooses to publish. Outreach templates are in
[docs/outreach/OUTREACH_DRAFTS.md](../outreach/OUTREACH_DRAFTS.md).

## Affiliation

Open Unification is independent. It does not claim affiliation with, or endorsement by, any university, institute or
company. Participants' affiliations are listed only with their explicit consent.
