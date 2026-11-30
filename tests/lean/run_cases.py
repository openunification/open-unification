#!/usr/bin/env python3
"""Runs the adversarial Lean verification cases in tests/lean/cases.json. Exit 1 if any verdict is wrong."""
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "verification" / "lean"))
from check_submission import check  # noqa: E402

cases = json.loads((Path(__file__).with_name("cases.json")).read_text(encoding="utf-8"))["cases"]
only = set(sys.argv[1:])
bad = 0
for c in cases:
    if only and c["name"] not in only:
        continue
    with tempfile.TemporaryDirectory(prefix="ou-case-") as tmp:
        d = Path(tmp)
        (d / "Proof.lean").write_text(c["lean"], encoding="utf-8")
        (d / "submission.json").write_text(json.dumps({"problem": "OU-GR-901", "verification": {"tier": 1, "artifact": c.get("artifact", "Proof.lean")}}), encoding="utf-8")
        res = check(d, ROOT, _lint=not c.get("nolint", False))
    got = "pass" if res["passed"] else "fail"
    ok = got == c["expect"]
    bad += not ok
    print(f"{'ok  ' if ok else 'FAIL'} {c['name']:<32} expected={c['expect']} got={got}  {'; '.join(res['errors'])[:140]}")
print(f"\n{len(cases) - bad if not only else ''} correct, {bad} wrong")
sys.exit(1 if bad else 0)
