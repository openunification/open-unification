# Research groups

A research group is a self-organized team with a shared research focus. Groups appear at
<https://openunification.github.io/open-unification/groups/>.

- **Found a group.** Add `groups/<slug>.json` in a pull request, listing yourself among the `coordinators`. Fields
  (validated by `tools/lib/community.mjs`):
  - `slug` and `name`;
  - `description`, at least 20 characters;
  - `coordinators`, as GitHub logins;
  - `focus_categories`, as taxonomy category codes;
  - `problems` (optional), as problem IDs;
  - `website` (optional, https);
  - `created` (YYYY-MM-DD).
- **Join a group.** Add its slug to `groups` in your own profile (`contributors/<login>.json`).
- **Edit a group.** Only its coordinators may edit it; maintainers may remove it.
- **Recognition.** Establishing a research group that becomes active can earn the founder 100 Research Points. A
  maintainer grants them with `/recognize ... research-group` after review (see `docs/PARTICIPATION.md`). A group
  confers no scientific authority and implies no institutional affiliation.
