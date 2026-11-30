/-
DEMONSTRATION SUBMISSION — infrastructure test on a textbook benchmark (OU-GR-901).
Not an original scientific result. Licensed under Apache-2.0.
-/
import OpenUnification.Statements.OU_GR_901

theorem solution : OpenUnification.Statements.OU_GR_901 := by
  intro v γ t x h
  have key : (γ * (t - v * x)) ^ 2 - (γ * (x - v * t)) ^ 2
      = γ ^ 2 * (1 - v ^ 2) * (t ^ 2 - x ^ 2) := by ring
  rw [key, h, one_mul]
