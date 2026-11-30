/-
Trusted statement for OU-GR-026 (class C formalization task — established result; no discovery credit).
Christodoulou's irreducible mass for Kerr, geometric units. `Mirr2` denotes `M_irr²`.
Copyright Open Unification contributors. Licensed under Apache-2.0.
-/
import Mathlib.Analysis.SpecialFunctions.Sqrt

namespace OpenUnification.Statements

/-- With `r₊ = M + √(M² − a²)`, `J = aM` and `M_irr² = (r₊² + a²)/4`: `M_irr² = M r₊ / 2`,
`M² = M_irr² + J²/(4 M_irr²)`, `M_irr² ≥ M²/2`, with equality iff `|a| = M`. -/
def OU_GR_026 : Prop :=
  ∀ (M a : ℝ), 0 < M → |a| ≤ M →
    let rp := M + √(M ^ 2 - a ^ 2)
    let Mirr2 := (rp ^ 2 + a ^ 2) / 4
    let J := a * M
    Mirr2 = M * rp / 2 ∧
    M ^ 2 = Mirr2 + J ^ 2 / (4 * Mirr2) ∧
    M ^ 2 / 2 ≤ Mirr2 ∧
    (Mirr2 = M ^ 2 / 2 ↔ |a| = M)

end OpenUnification.Statements
