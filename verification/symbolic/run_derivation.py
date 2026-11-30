#!/usr/bin/env python3
"""Tier-2 (symbolic) / tier-3 (computational) runner.

Usage: python verification/symbolic/run_derivation.py <submission-dir> [--json OUT] [--timeout S]

The submission's derivation script is UNTRUSTED. It is run:
  * from a fresh temporary copy of the submission directory as its working directory,
  * with `python -I` (isolated mode: no user site-packages, no PYTHON* env vars, script dir not trusted),
  * with a scrubbed environment (no tokens/secrets), a wall-clock timeout and (on POSIX) CPU/memory limits,
  * in CI, as the separate unprivileged user named by OU_SANDBOX_USER inside a fresh network namespace, so it
    cannot modify the runner's files (trusted checkout, PR checkout, verdicts) or use the network,
  * only inside an unprivileged CI job with a read-only token and no secrets (see .github/workflows/verify.yml).
Without OU_SANDBOX_USER (local use) the script runs as the current user and CAN read your files: only run
submissions you have read.

Contract: the script must state its assumptions, and print one line per check of the form
    OU-CHECK PASS <name>   or   OU-CHECK FAIL <name>
and exit 0 only if all checks pass. A passing run means the stated derivation reproduces; it is not a
general proof, and numerical (tier 3) results are never presented as proofs.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

CHECK = re.compile(r"^OU-CHECK (PASS|FAIL) (.+)$", re.M)


def limits():  # POSIX only
    import resource  # noqa: PLC0415
    resource.setrlimit(resource.RLIMIT_CPU, (600, 600))
    resource.setrlimit(resource.RLIMIT_AS, (4 << 30, 4 << 30))
    resource.setrlimit(resource.RLIMIT_NPROC, (256, 256))


def run(sub: Path, timeout: int) -> dict:
    res = {"submission": sub.as_posix(), "passed": False, "checks": [], "errors": []}
    manifest = json.loads((sub / "submission.json").read_text(encoding="utf-8"))
    tier = manifest.get("verification", {}).get("tier")
    art = manifest.get("verification", {}).get("artifact", "")
    res["tier"] = tier
    if tier not in (2, 3):
        res["errors"].append(f"tier {tier} is not a symbolic/computational submission")
        return res
    if not re.fullmatch(r"[A-Za-z0-9_.-]+\.py", art) or not (sub / art).is_file():
        res["errors"].append(f"artifact {art!r} missing or not a .py file")
        return res
    if tier == 3 and not manifest["verification"].get("precision_and_error_analysis"):
        res["errors"].append("tier 3 submissions must document precision_and_error_analysis")
    with tempfile.TemporaryDirectory(prefix="ou-sym-") as tmp:
        work = Path(tmp) / "sub"
        shutil.copytree(sub, work)
        env = {"PATH": os.environ.get("PATH", ""), "HOME": tmp, "TMPDIR": tmp, "PYTHONHASHSEED": "0", "SYSTEMROOT": os.environ.get("SYSTEMROOT", "")}
        cmd = [sys.executable, "-I", art]
        user = os.environ.get("OU_SANDBOX_USER")
        if user and os.name == "posix":
            if not re.fullmatch(r"[a-z_][a-z0-9_-]{0,31}", user):
                res["errors"].append("invalid OU_SANDBOX_USER")
                return res
            os.chmod(tmp, 0o777)
            for root, dirs, files in os.walk(tmp):
                for n in dirs + files:
                    os.chmod(os.path.join(root, n), 0o777)
            envargs = [f"{k}={v}" for k, v in env.items() if v]
            cmd = ["sudo", "-n", "unshare", "--net", "--", "sudo", "-n", "-u", user, "env", "-i", *envargs, *cmd]
        try:
            p = subprocess.run(cmd, cwd=work, env=env, capture_output=True, text=True, timeout=timeout,
                               preexec_fn=limits if os.name == "posix" else None)
        except subprocess.TimeoutExpired:
            res["errors"].append(f"timed out after {timeout}s")
            return res
    out = p.stdout[-20000:]
    res["log"] = (out + p.stderr[-4000:])[-8000:]
    res["checks"] = [{"status": s, "name": n.strip()} for s, n in CHECK.findall(out)]
    if not res["checks"]:
        res["errors"].append("no OU-CHECK lines printed")
    if any(c["status"] == "FAIL" for c in res["checks"]):
        res["errors"].append("one or more checks failed")
    if p.returncode != 0:
        res["errors"].append(f"exit code {p.returncode}")
    res["passed"] = not res["errors"]
    return res


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("submission")
    ap.add_argument("--json")
    ap.add_argument("--timeout", type=int, default=900)
    a = ap.parse_args()
    r = run(Path(a.submission).resolve(), a.timeout)
    s = json.dumps(r, indent=2)
    if a.json:
        Path(a.json).write_text(s, encoding="utf-8")
    print(s)
    return 0 if r["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
