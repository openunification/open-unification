#!/usr/bin/env python3
"""Runs symbolic verifier fixtures: valid must pass, invalid must fail."""
import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "verification" / "symbolic"))
from run_derivation import run  # noqa: E402

bad = 0
for name, expect in [("valid", True), ("invalid", False)]:
    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp) / name
        shutil.copytree(Path(__file__).parent / "fixtures" / name, d)
        (d / "submission.json").write_text(json.dumps({"problem": "OU-GR-901", "verification": {"tier": 2, "artifact": "derivation.py"}}))
        r = run(d, 300)
    ok = r["passed"] == expect
    bad += not ok
    print(f"{'ok  ' if ok else 'FAIL'} {name}: passed={r['passed']} {r['errors']}")
sys.exit(1 if bad else 0)
