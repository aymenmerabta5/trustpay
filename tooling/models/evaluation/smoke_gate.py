"""Cheap deterministic smoke gate for the offline fraud evaluation.

The Python evaluation is not part of the Bun CI workflow, so this is the
documented local gate (run it before touching any evaluation script):

    python tooling/models/evaluation/smoke_gate.py

It runs, from this directory, with the pinned requirements installed:

1. ``walkforward_eval.py --smoke`` twice (one fold, 60 iterations, no
   bootstrap, nothing written) and requires the two runs to print identical
   metric lines. This catches non-determinism and broken feature construction
   without paying for the full four-fold protocol.
2. ``calibrate_thresholds.py --self-test``, which proves the calibration fit
   is validation-only (corrupting every test row leaves the fit arrays
   byte-identical).

Exit code 0 only if both checks pass. It writes nothing.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
METRIC = re.compile(r"^\s*\[(with_scenario|no_scenario)\]")
TIMING = re.compile(r"\s*\(\d+(?:\.\d+)?s\)\s*$")
EXPECTED_METRIC_LINES = 2  # one fold x two variants in --smoke


def run(args: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-u", *args],
        cwd=ROOT, capture_output=True, text=True, timeout=1800,
    )


def metric_lines(stdout: str) -> list[str]:
    """Metric lines with the wall-clock suffix removed (fit time is not a result)."""
    return [TIMING.sub("", line.strip()) for line in stdout.splitlines() if METRIC.match(line)]


def main() -> int:
    failures: list[str] = []

    runs = []
    for attempt in (1, 2):
        proc = run(["walkforward_eval.py", "--smoke"])
        lines = metric_lines(proc.stdout)
        print(f"walkforward --smoke run {attempt}: exit={proc.returncode} "
              f"metric_lines={len(lines)}")
        if proc.returncode != 0:
            print(proc.stderr[-2000:])
            failures.append(f"walkforward --smoke run {attempt} failed")
        if len(lines) != EXPECTED_METRIC_LINES:
            failures.append(
                f"walkforward --smoke run {attempt}: expected "
                f"{EXPECTED_METRIC_LINES} metric lines, got {len(lines)}")
        runs.append(lines)

    if len(runs) == 2 and all(len(r) == EXPECTED_METRIC_LINES for r in runs):
        if runs[0] == runs[1]:
            print("determinism: PASS (both smoke runs printed identical metrics)")
        else:
            failures.append("determinism: smoke runs differ")
            for a, b in zip(runs[0], runs[1]):
                if a != b:
                    print(f"  run1: {a}\n  run2: {b}")

    proc = run(["calibrate_thresholds.py", "--self-test"])
    ok = proc.returncode == 0 and "self-test:" in proc.stdout
    print(f"calibrate --self-test: exit={proc.returncode} "
          f"{'PASS' if ok else 'FAIL'}")
    if not ok:
        print(proc.stdout[-1000:])
        print(proc.stderr[-2000:])
        failures.append("calibrate --self-test failed")

    if failures:
        print("\nSMOKE GATE: FAIL")
        for f in failures:
            print(f"- {f}")
        return 1
    print("\nSMOKE GATE: PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
