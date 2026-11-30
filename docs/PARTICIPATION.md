# Research participation, Research Points and referrals

This document describes how Open Unification records research time (**Research Points**, RP), how researchers
register and invite colleagues, and the safeguards around both. Scientific credit (**Contribution Score**) and
**Research Impact** are described in [policies/POINTS.md](policies/POINTS.md). The three measures are always kept
separate.

## Principles

- RP measure **participation**, not competence, correctness or scientific value.
- RP are never converted into Contribution Score and confer no authority to approve results.
- RP have no monetary value, cannot be redeemed or transferred, and are not publicly ranked.
- Nothing is monitored. There is no keystroke, screen or activity tracking. The record consists only of the commands a
  researcher chooses to post.

## Architecture

The site is static (GitHub Pages) and has no server of its own. Participation therefore uses the same GitHub-native
mechanism as [reservations](RESERVATIONS.md):

1. A researcher posts a command as a comment on the pinned issue labelled `research-sessions`, from the website
   (`/session/`, which generates the command), from the CLI (`node tools/ou.mjs session ...`, which posts with their own
   `gh` login), or by typing it.
2. `.github/workflows/reservations.yml` runs `tools/reserve-bot.mjs`. The bot never checks out or runs contributor
   code.
3. The bot appends events to `participation/log.jsonl` on the `coordination` branch. The log is an append-only,
   hash-chained (`prev_hash` = SHA-256 of the previous event) and auditable ledger. The bot then recomputes
   `participation/totals.json` from the whole log.
4. **Time is GitHub's comment creation timestamp**, never a client clock. Each comment id is processed once, so
   duplicate deliveries, page refreshes and multiple tabs cannot add time. Totals are a pure function of the log
   (`tools/lib/participation.mjs`, `fold`), so events that arrive out of order still give the same result.
5. Writes use compare-and-swap (non-force push with retry), as for reservations.

No credentials are needed beyond the workflow's own `GITHUB_TOKEN`, scoped to the coordination branch.

## Commands

| Command | Effect |
|---|---|
| `/register [ref=<login>]` | Register for participation, optionally crediting the person who invited you |
| `/session start [OU-ID] type=<type> [note="..."]` | Start a session. Types: `governance/participation.json` → `session_types` |
| `/session pause` / `/session resume` | Pause and resume |
| `/session checkpoint [note="..."] [evidence=<PR or commit URL>]` | Confirm you are still working |
| `/session end [note="..."] [evidence=<URL>]` | End the session |
| `/session log minutes=N type=<type> [OU-ID] [date=YYYY-MM-DD] [note="..."]` | Self-report earlier research time |
| `/compute start [OU-ID]` / `/compute end` | Record unattended computation (earns no RP) |
| `/recognize @login onboarding-assistance newcomer=@x reason="..."` | Maintainers: verified onboarding help |
| `/recognize @login research-group group=<slug> reason="..."` | Maintainers: an established research group |
| `/revoke-rp E-NNNNNN reason="..."` | Maintainers: revoke an award or session |

Successful commands get a 👍 reaction. Refused commands get a reply explaining why. Notes in commands are
**public**. Private notes stay on your device: in the browser (`/session/` page) or under
`~/.open-unification/notes` (`ou session note`).

## Crediting rules (`governance/participation.json`)

- 1 RP per `minutes_per_rp` (10) credited minutes.
- **Checkpoints.** After each start, resume or checkpoint, at most `checkpoint_interval_minutes` (60) are credited.
  For long sessions, post a checkpoint now and then. An unattended open session stops accruing after an hour.
- **Limits.** A session is credited for at most `max_session_hours` (8). A UTC day is credited for at most
  `max_credited_minutes_per_day` (600), and sessions that cross midnight are split.
- **One session at a time.** A second `/session start` is refused while one is open.
- **Three kinds of time**, always labelled:
  - *recorded*: a live session;
  - *substantiated*: a live session ended or checkpointed with `evidence=` linking your own pull request or commit
    from the last 24 hours that adds a notebook entry, a submission or a proposal;
  - *self-reported*: `/session log`, capped per entry, per day and per 7 days, and at most 7 days back.
- **Unattended computation** (`/compute`) is recorded separately and earns no RP, because machine run time is not
  human effort. AI-assisted work that you actively direct is ordinary research time (`type=ai-assisted`).
- An open session is shown provisionally (credited so far, checkpoint deadline) and is added to the permanent totals
  only when it ends.

Participation milestones are at 10, 25, 50, 100, 250, 500, 1000, 2500, 5000 and 10000 RP. There are no streaks, no
penalties for inactivity, no reminders and no decay. Recorded progress is never lost.

## Referrals

Researchers can share an invitation link (`/join/?ref=<login>`, or `node tools/ou.mjs referral-link <login>`). The
invited person **chooses** whether to credit the referrer, by registering with `/register ref=<login>`.

| Milestone of the referred researcher | RP to the referrer |
|---|---|
| Registration | 5 |
| First substantive investigation (a merged research-notebook entry) | 15 |
| First accepted scientific contribution (a non-demonstration ledger award) | 30 |
| Verified onboarding assistance (maintainer `/recognize`) | 10 |
| Establishing an active research group (maintainer `/recognize`, after review) | 100 |

Milestones are **observed in merged repository data** by the bot, never self-declared. Each is credited once per
referred person, and only to the **direct** referrer (single level).

Community distinctions: Community Contributor (5 active referrals), Community Builder (25), Research Community
Organizer (100), Research Network Contributor (250). An *active* referral is one who has completed a substantive
investigation. These distinctions recognize outreach, not scientific expertise.

### Safeguards

- Participation is free. RP have no monetary value and are non-transferable. There is no cryptocurrency, no
  commission and no multi-level structure. People you referred cannot earn you points through their own referrals.
- Not credited:
  - self-referrals;
  - mutual referrals;
  - referrers who are not registered;
  - accounts younger than `min_account_age_days` (30), checked from the public GitHub account creation date.
- **Caps.** At most `max_credited_registrations_per_30_days` (10) credited registrations, and
  `max_referral_rp_per_30_days` (150) referral RP, per referrer in any 30 days. Caps are configurable.
- **No automated registration.** Comments from bot accounts are ignored, and every command must come from the
  account it registers.
- **No contact lists, no unsolicited invitations.** Open Unification never uploads address books and never sends
  invitations on anyone's behalf. Do not send bulk or unsolicited invitations.
- Maintainers can revoke any award (`/revoke-rp`), and the revocation is itself recorded in the ledger.
- The referral page shows aggregate activity of the researchers you introduced. A referral grants no ownership of,
  authorship of, or credit for their work.

### Privacy limitation

Because the site has no private backend, referral relationships and session events are **public** on the coordination
branch, as are the commands that created them. The referral "dashboard" is a view of public data, not a private
account page. If the project later needs private referral data, it requires a small authenticated service (for example
a serverless function with GitHub OAuth and a private database). That needs a maintainer decision, credentials and
possibly costs, and is **not implemented**.

## Maintainer setup

1. Create the `research-sessions` label (`tools/setup-github.sh` does this).
2. Open an issue with that label (for example "Research sessions and registration"), pin it, and optionally record its
   number in `governance/participation.json` → `issue`.
3. Keep the `coordination` branch unprotected for the workflow's `GITHUB_TOKEN` (as for reservations).
4. Testing with real comments needs a second GitHub account, because a maintainer cannot refer themselves.

## Tests

- `tests/js/participation.test.mjs` covers:
  - crediting, checkpoints, pauses, overlapping sessions, duplicate comments and out-of-order events;
  - session and daily caps, midnight splitting, self-report caps, unattended computation and evidence;
  - referral abuse (self, mutual, young account, unknown referrer, duplicate milestones, caps, single level);
  - distinctions, authorization of recognition and revocation, and tamper detection.
- `tests/js/research-e2e.test.mjs` runs the whole workflow against a local git remote with the real bot.
