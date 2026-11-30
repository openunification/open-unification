/-
Trusted statement for OU-GR-024 (class C formalization task — established result; no discovery credit).
Kerr horizon algebra in geometric units (G = c = 1). The closed forms for area, surface gravity and horizon
angular velocity are taken as definitions (see the problem record); this statement checks their algebra.
Copyright Open Unification contributors. Licensed under Apache-2.0.
-/
import Mathlib.Analysis.SpecialFunctions.Sqrt
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Basic

namespace OpenUnification.Statements

open Real

/-- Horizon radii `r± = M ± √(M² − a²)` of the Kerr metric with mass `M > 0` and spin parameter `|a| ≤ M`
satisfy the horizon equation and the stated closed forms for area `A = 4π(r₊² + a²)`, surface gravity
`κ = (r₊ − r₋)/(2(r₊² + a²))` and angular velocity `Ω_H = a/(r₊² + a²)`; in the Schwarzschild case `a = 0`,
`r₊ = 2M`, `A = 16πM²` and `κ = 1/(4M)`. -/
def OU_GR_024 : Prop :=
  ∀ (M a : ℝ), 0 < M → |a| ≤ M →
    let rp := M + √(M ^ 2 - a ^ 2)
    let rm := M - √(M ^ 2 - a ^ 2)
    (rp ^ 2 - 2 * M * rp + a ^ 2 = 0 ∧ rm ^ 2 - 2 * M * rm + a ^ 2 = 0 ∧
      rp + rm = 2 * M ∧ rp * rm = a ^ 2 ∧
      4 * π * (rp ^ 2 + a ^ 2) = 8 * π * M * rp ∧
      (rp - rm) / (2 * (rp ^ 2 + a ^ 2)) = √(M ^ 2 - a ^ 2) / (2 * M * rp) ∧
      a / (rp ^ 2 + a ^ 2) = a / (2 * M * rp)) ∧
    (a = 0 → rp = 2 * M ∧ 4 * π * (rp ^ 2 + a ^ 2) = 16 * π * M ^ 2 ∧
      (rp - rm) / (2 * (rp ^ 2 + a ^ 2)) = 1 / (4 * M))

end OpenUnification.Statements
