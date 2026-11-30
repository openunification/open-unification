# Scientific attribution policy

1. **The accepted GitHub contribution record is the source of truth.** A result is attributed through its merged
   submission directory and its ledger entry in `ledger/ledger.jsonl`.
2. **All substantive contributors are named.** `submission.json` lists every human contributor (GitHub login,
   optional ORCID, role) and every AI system that materially contributed. The submitting account is **not**
   automatically the sole author of a collaborative result.
3. **Point splits** are proposed in the manifest (`share`) and finalized by the accepting maintainer, who records
   the recipients and shares in the ledger. Disputes go to a public discussion and are decided by maintainers. The
   decision and its reasons are recorded.
4. **AI systems receive attribution, not points.** Points go only to the humans responsible for a contribution.
   Declared AI models are recorded in the ledger and shown on the result page.
5. **Organizational roles are not authorship of results.** Maintainers who review or accept a result are not its
   authors unless they are listed as contributors. Creating and maintaining the platform (infrastructure,
   verification system, curated database) is credited separately: to its creator, Michael Grillo (@mjg397), and the
   project contributors in `CITATION.cff`, the README and the About page. It earns no points. Points are only for
   accepted contributions to problems, which the founder earns like anyone else.
6. **Prior work** must be cited in `prior_work`. Building on another contributor's accepted result requires citing
   its ledger number.
7. **Citation.** Each accepted result has a stable citation: contributors, title, record ID and ledger number,
   repository path. Tagged releases of the repository are citable through `CITATION.cff`. Contributors are free to
   publish their results in journals. Please cite the Open Unification record and keep it updated.
8. **Corrections** to attribution are made by appending a reversal and a corrected award, never by editing history.
