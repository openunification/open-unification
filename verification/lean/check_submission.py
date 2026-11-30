#!/usr/bin/env python3
"""Tier-1 formal verification of an Open Unification submission.

Usage:  python verification/lean/check_submission.py <submission-dir> [--trusted-root DIR] [--json OUT]

Security model
--------------
* The trusted root (statements, problem records, this script) MUST come from the protected base branch,
  never from the pull request. CI checks out the base branch into a separate directory and runs this
  script from there, passing only the submission directory from the PR.
* The submission's Proof.lean is compiled as an isolated module `Candidate`. A separate trusted file
  then imports it and checks `_root_.solution` against the trusted declaration named in the problem
  record. Because the check lives in a different file, the submission cannot inject `variable`/`include`
  hypotheses, reopen namespaces, or shadow the statement.
* `#print axioms` on the trusted check theorem must report only Lean's standard axioms.
* A conservative source lint rejects sorry/admit/axiom, metaprogramming, compile-time evaluation,
  option changes and imports outside Mathlib / trusted statements. False positives are acceptable.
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

ALLOWED_AXIOMS = {"propext", "Classical.choice", "Quot.sound"}
MAX_BYTES = 200_000
COMPILE_TIMEOUT_S = 1200

# Tokens forbidden anywhere in the source (comments included — keep submissions clean).
FORBIDDEN = [
    r"\bsorry\b", r"\badmit\b", r"\baxiom\b", r"\baxioms\b", r"\bunsafe\b",
    r"\bimplemented_by\b", r"\bextern\b", r"\bnative_decide\b", r"\bofReduceBool\b", r"\btrustCompiler\b",
    r"\bset_option\b", r"\bmacro\b", r"\bmacro_rules\b", r"\bsyntax\b", r"\belab\b", r"\belab_rules\b",
    r"\bdeclare_syntax_cat\b", r"\brun_cmd\b", r"\brun_tac\b", r"\brun_elab\b", r"#eval\b", r"#exit\b", r"#reduce\b", r"#guard\b",
    r"\binitialize\b", r"\bbuiltin_initialize\b", r"\bLean\.Elab\b", r"\bLean\.Meta\b", r"\baddDecl\b",
    r"\bdebug\.", r"\bnamespace\s+OpenUnification\b", r"\bnamespace\s+_root_\b", r"«\s*OpenUnification",
    r"\b(?:def|abbrev|theorem|lemma|instance|structure|inductive|class|opaque|noncomputable\s+def)\s+(?:_root_\.)?OpenUnification\b", r"@\[\s*(?:extern|implemented_by|csimp|init)\b",
    r"\bstd_sorry\b", r"\bsorryAx\b", r"\blocal\s+instance\b.*\bDecidable\b",
]
IMPORT_RE = re.compile(r"^\s*import\s+(.+)$", re.M)
ALLOWED_IMPORT = re.compile(r"^(Mathlib(\.[A-Za-z0-9_]+)*|OpenUnification\.Statements\.[A-Za-z0-9_]+)$")
TOP_LEVEL_SOLUTION = re.compile(r"^(theorem|lemma)\s+solution\b", re.M)


def lint(src: str) -> list[str]:
    errs = []
    if len(src.encode()) > MAX_BYTES:
        errs.append(f"file larger than {MAX_BYTES} bytes")
    for pat in FORBIDDEN:
        m = re.search(pat, src)
        if m:
            line = src.count("\n", 0, m.start()) + 1
            errs.append(f"forbidden construct `{m.group(0)}` at line {line}")
    imports_block = src.split("\n")
    for m in IMPORT_RE.finditer(src):
        for mod in m.group(1).split():
            if not ALLOWED_IMPORT.match(mod):
                errs.append(f"import `{mod}` not allowed (only Mathlib.* and OpenUnification.Statements.*)")
    if not TOP_LEVEL_SOLUTION.search(src):
        errs.append("must declare `theorem solution : <trusted statement>` at top level (column 0)")
    del imports_block
    return errs


def run(cmd: list[str], cwd: Path, env: dict | None = None, timeout: int = COMPILE_TIMEOUT_S):
    p = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout + p.stderr


def lake_lean_path(formal: Path, lake: str) -> str:
    code, out = run([lake, "env", sys.executable, "-c", "import os;print(os.environ.get('LEAN_PATH',''))"], formal, timeout=300)
    if code != 0:
        raise RuntimeError("could not obtain LEAN_PATH from lake:\n" + out)
    return out.strip().splitlines()[-1]


def check(sub_dir: Path, trusted: Path, _lint: bool = True) -> dict:
    """`_lint=False` exists only so tests can prove the kernel-level defenses hold without the lint layer."""
    result = {"submission": str(sub_dir.as_posix()), "tier": 1, "passed": False, "errors": [], "axioms": None}
    manifest_p = sub_dir / "submission.json"
    if not manifest_p.is_file():
        result["errors"].append("submission.json missing")
        return result
    manifest = json.loads(manifest_p.read_text(encoding="utf-8"))
    pid = manifest.get("problem", "")
    if not re.fullmatch(r"OU-[A-Z]+-[0-9]{3}", pid):
        result["errors"].append("invalid problem id")
        return result
    cat = pid.split("-")[1]
    prob_p = trusted / "problems" / cat / f"{pid}.json"
    if not prob_p.is_file():
        result["errors"].append(f"problem {pid} not found in trusted database")
        return result
    prob = json.loads(prob_p.read_text(encoding="utf-8"))
    decl = (prob.get("formalization") or {}).get("lean_decl")
    if not decl or not re.fullmatch(r"OpenUnification\.Statements\.[A-Za-z0-9_]+", decl):
        result["errors"].append(f"problem {pid} has no trusted Lean statement; tier-1 verification unavailable")
        return result
    result["statement"] = decl
    art = (manifest.get("verification") or {}).get("artifact", "Proof.lean")
    if not re.fullmatch(r"[A-Za-z0-9_.-]+\.lean", str(art)):
        result["errors"].append("verification.artifact must be a plain .lean file name inside the submission directory")
        return result
    proof_p = sub_dir / art
    if proof_p.suffix != ".lean" or not proof_p.is_file():
        result["errors"].append(f"Lean artifact {art} missing")
        return result
    src = proof_p.read_text(encoding="utf-8")
    if _lint:
        result["errors"].extend(lint(src))
    if result["errors"]:
        return result

    lake = shutil.which("lake") or str(Path.home() / ".elan" / "bin" / "lake")
    formal = trusted / "formal"
    with tempfile.TemporaryDirectory(prefix="ou-lean-") as tmp:
        work = Path(tmp)
        (work / "Candidate.lean").write_text(src, encoding="utf-8")
        # The trusted statement module is imported explicitly. If the candidate (re)defines the trusted
        # declaration under any spelling, the two imports collide and the check fails (audit finding C1).
        (work / "Check.lean").write_text(
            f"import {decl}\n"
            "import Candidate\n"
            f"theorem _ou_trusted_check : _root_.{decl} := _root_.solution\n"
            "#print axioms _ou_trusted_check\n",
            encoding="utf-8",
        )
        try:
            base = lake_lean_path(formal, lake)
        except Exception as e:  # noqa: BLE001
            result["errors"].append(str(e))
            return result
        env = dict(os.environ)
        env["LEAN_PATH"] = os.pathsep.join([str(work), base]) if base else str(work)
        lean = str(Path(lake).with_name("lean" + Path(lake).suffix))
        try:
            code, out = run([lake, "env", lean, f"--root={work}", "-o", str(work / "Candidate.olean"), str(work / "Candidate.lean")], formal, env)
        except subprocess.TimeoutExpired:
            result["errors"].append(f"compilation exceeded {COMPILE_TIMEOUT_S}s")
            return result
        result["compile_log"] = out[-4000:]
        if code != 0 or re.search(r"\berror\b", out):
            result["errors"].append("Candidate.lean failed to compile")
            return result
        if re.search(r"declaration uses 'sorry'", out):
            result["errors"].append("proof uses sorry")
            return result
        code, out = run([lake, "env", lean, f"--root={work}", str(work / "Check.lean")], formal, env)
        result["check_log"] = out[-4000:]
        if code != 0 or re.search(r"\berror\b", out):
            result["errors"].append("`solution` does not have the trusted statement's type (statement mismatch or missing)")
            return result
        m = re.search(r"depends on axioms: \[([^\]]*)\]", out)
        axioms = set() if "does not depend on any axioms" in out else (
            {a.strip() for a in m.group(1).split(",") if a.strip()} if m else None)
        if axioms is None:
            result["errors"].append("could not read #print axioms output")
            return result
        result["axioms"] = sorted(axioms)
        extra = axioms - ALLOWED_AXIOMS
        if extra:
            result["errors"].append(f"non-standard axioms used: {sorted(extra)}")
            return result
    result["passed"] = True
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("submission")
    ap.add_argument("--trusted-root", default=str(Path(__file__).resolve().parents[2]))
    ap.add_argument("--json")
    a = ap.parse_args()
    res = check(Path(a.submission).resolve(), Path(a.trusted_root).resolve())
    text = json.dumps(res, indent=2)
    if a.json:
        Path(a.json).write_text(text, encoding="utf-8")
    print(text)
    return 0 if res["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
