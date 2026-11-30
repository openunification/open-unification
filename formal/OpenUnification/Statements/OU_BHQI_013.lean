/-
Trusted statement for OU-BHQI-013 (class E benchmark — established result; no discovery credit).
BTZ entropy from the Cardy formula, leading order (applicability conditions of Cardy are physics assumptions
recorded in the problem record, not part of this algebraic statement).
Copyright Open Unification contributors. Licensed under Apache-2.0.
-/
import Mathlib.Analysis.SpecialFunctions.Sqrt
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Basic

namespace OpenUnification.Statements

open Real

/-- For AdS radius `ℓ > 0`, Newton constant `G > 0` and horizon radii `r₊ ≥ r₋ ≥ 0`, with
`M = (r₊² + r₋²)/(8Gℓ²)`, `J = r₊r₋/(4Gℓ)`, `c = c̄ = 3ℓ/(2G)`, `L₀ = (ℓM + J)/2`, `L̄₀ = (ℓM − J)/2`:
`2π√(c L₀/6) + 2π√(c̄ L̄₀/6) = 2π r₊/(4G)`, the Bekenstein–Hawking entropy of the BTZ black hole. -/
def OU_BHQI_013 : Prop :=
  ∀ (ℓ G rp rm : ℝ), 0 < ℓ → 0 < G → 0 ≤ rm → rm ≤ rp →
    let M := (rp ^ 2 + rm ^ 2) / (8 * G * ℓ ^ 2)
    let J := rp * rm / (4 * G * ℓ)
    let c := 3 * ℓ / (2 * G)
    let L0 := (ℓ * M + J) / 2
    let L0bar := (ℓ * M - J) / 2
    2 * π * √(c * L0 / 6) + 2 * π * √(c * L0bar / 6) = 2 * π * rp / (4 * G)

end OpenUnification.Statements
