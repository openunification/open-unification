# Security policy

## Reporting a vulnerability

Please **do not** open a public issue. Report privately through GitHub's private vulnerability reporting:
https://github.com/openunification/open-unification/security/advisories/new

We aim to acknowledge reports within 7 days. Please include reproduction steps and the impact you observed.

## Scope

We especially want reports of:

- ways for a pull request to obtain repository write access, secrets or deployment credentials;
- ways to make the verifier accept an invalid proof (statement substitution, axiom smuggling, kernel bypass,
  `sorry` evasion, environment tampering);
- ways to change scores, ledger entries or acceptance records without maintainer approval;
- script injection or XSS on the website through problem records or submissions;
- prompt-injection payloads in repository content that cause participating agents to take harmful actions.

A clever, responsibly reported verifier bypass will be credited in the ledger as a `review` contribution.

## Design summary

See [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md). In brief: untrusted PR code runs only in `pull_request`
workflows with read-only tokens and no secrets. The verifier, statements and scoring rules are always loaded from the
protected base branch. Acceptance and scoring are separate human actions, and deployment runs only from `main`.
