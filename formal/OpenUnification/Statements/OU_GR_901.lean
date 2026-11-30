/-
Trusted statement for OU-GR-901 (class E benchmark — an established result; no discovery credit).
Copyright Open Unification contributors. Licensed under Apache-2.0.
-/
import Mathlib.Data.Real.Basic
import Mathlib.Tactic.Ring

namespace OpenUnification.Statements

/-- Invariance of the 1+1-dimensional Minkowski interval under a Lorentz boost with velocity `v`
(units with c = 1) and Lorentz factor `γ` satisfying `γ² (1 - v²) = 1`:
`t' = γ (t - v x)`, `x' = γ (x - v t)` implies `t'² - x'² = t² - x²`. -/
def OU_GR_901 : Prop :=
  ∀ (v γ t x : ℝ), γ ^ 2 * (1 - v ^ 2) = 1 →
    (γ * (t - v * x)) ^ 2 - (γ * (x - v * t)) ^ 2 = t ^ 2 - x ^ 2

end OpenUnification.Statements
