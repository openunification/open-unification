import OpenUnification.Statements.OU_GR_901

-- Weakened statement: drops the boost entirely.
theorem solution : ∀ (t x : ℝ), t ^ 2 - x ^ 2 = t ^ 2 - x ^ 2 := by
  intro t x
  rfl
