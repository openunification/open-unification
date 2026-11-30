"""Fixture: a WRONG derivation (drops gamma on x') that must be rejected."""
import sympy as sp

v, t, x = sp.symbols("v t x", real=True)
gamma = 1 / sp.sqrt(1 - v**2)
tp, xp = gamma * (t - v * x), (x - v * t)
ok = sp.simplify(tp**2 - xp**2 - (t**2 - x**2)) == 0
print(f"OU-CHECK {'PASS' if ok else 'FAIL'} interval-invariance")
raise SystemExit(0 if ok else 1)
