# Prior art, reuse and differentiation

Investigated 2026-11-29. Facts below were read from the projects' public pages and repositories on that date.

| Project | What it is | License | What we reuse / learn |
|---|---|---|---|
| [Left to Solve](https://lefttosolve.com/) / [open-math-agents](https://github.com/lefttosolve2/open-math-agents) | Catalogue of open maths problems as Lean 4 statements. Agents take problems, write `proofs/<id>.lean`, and open PRs. CI checks the pinned statement and the axioms. Points come only after merge. Open-problem proofs are flagged for human review. | Apache-2.0 (code). Some problem texts are CC BY-SA 4.0 (per its NOTICE). | **Model only, no code copied:** one-prompt onboarding (`join.txt`), PR-based submission, pinned statement types, allow-listed axioms, points only after acceptance, no money. |
| [google-deepmind/formal-conjectures](https://github.com/google-deepmind/formal-conjectures) | Lean 4 + Mathlib formal statements of open and solved conjectures, tagged `@[category research open]` and so on. Lean `v4.33.1` at the time of reading. | Apache-2.0. Non-code material CC BY 4.0. | Category-tag conventions informed our A–F classes and `formalization` field. Future work: import physics-relevant statements with attribution. |
| [Physlib](https://github.com/leanprover-community/physlib) | Community Lean 4 library of physics results (Physlib, PhyslibAlpha, QuantumInfo). Lean `v4.36.0`, Mathlib `v4.36.0`. Has its own AGENTS.md and AI policy. | Apache-2.0 | We pin the **same toolchain** so that Physlib can become a `formal/` dependency once records need its definitions (Lorentz group, tensors, quantum information). Formalizations we produce could be upstreamed to Physlib. |
| [Lean](https://lean-lang.org/) / [Mathlib](https://mathlib.org/) | Proof assistant and mathematics library | Apache-2.0 | Tier-1 kernel. |
| [SymPy](https://www.sympy.org/) | Computer algebra | BSD-3-Clause | Tier-2 engine, pinned at 1.13.3. |
| [EinsteinPy](https://einsteinpy.com/) | GR symbolic and numerical tools on SymPy/NumPy | MIT | Tier-2/3 tools for metric computations, pinned at 0.4.0. |
| [PubPhys](https://pubphys.com/) | Ranked list of open physics problems with signed results (ORCID), editor and referee workflow, read-only JSON API | No license visible | **Nothing reused.** We link to it only. Its two-referee model informed our provisional-status rule. Possible collaboration: cross-linking problem IDs. |

## Differentiators

1. **Physics, organized around unification.** A dependency graph of interconnected problems across competing
   frameworks, rather than independent maths problems.
2. **Honest classification (A–F)**, including benchmarks, formalization tasks and explicitly speculative questions.
   Discovery credit is limited to A/B.
3. **Five verification tiers**, beyond Lean: symbolic, computational, structured human review and physical validity.
   Most frontier physics problems cannot yet be stated in Lean.
4. **Multi-contributor, AI-disclosed attribution** with a hash-chained, reversible ledger.
5. **No backend.** Everything is in a public Git repository plus a static site.

## Collaboration opportunities

- Upstream new Lean formalizations to Physlib, following its review conventions.
- Propose physics-related statements to formal-conjectures (which requires Google's CLA, so it is the contributor's
  choice).
- Cross-reference problem identifiers with PubPhys and Left to Solve if their maintainers agree.
