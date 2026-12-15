"""Build the SHA-256 manifest for the frozen TrustPay fraud model package.

No model or data dependency: hashes files that already exist. Score arrays
(`*.npy`) are local scratch and are intentionally excluded from the manifest
and the Hugging Face upload.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
OUT = HERE / "manifest.json"

VERSION_IDS = [
    "v2_ratios",
    "v3_grid",
    "v3_partial_noscenario",
    "v3_strict_noscenario",
]

EXPORTS = [
    ("tooling/models/catboost/export_serving_bundle.py", "scripts/export_serving_bundle.py"),
    ("tooling/models/catboost/make_golden_fixture.py", "scripts/make_golden_fixture.py"),
    ("tooling/models/catboost/c1_report.py", "scripts/c1_report.py"),
    ("tooling/models/catboost/push_to_hf.py", "scripts/push_to_hf.py"),
    ("tooling/models/catboost/cat_feature_hashes.json", "scripts/cat_feature_hashes.json"),
    ("tooling/models/improvement/final_holdout_eval.py", "scripts/final_holdout_eval.py"),
    ("tooling/models/improvement/calibrate_serving.py", "scripts/calibrate_serving.py"),
    ("tooling/models/improvement/harness.py", "scripts/harness.py"),
    ("tooling/models/improvement/run_experiments.py", "scripts/run_experiments.py"),
    ("tooling/models/improvement/temporal_validation.py", "scripts/temporal_validation.py"),
    ("tooling/models/improvement/make_manifest.py", "scripts/make_manifest.py"),
    ("tooling/models/evaluation/scenario_provenance.py", "scripts/scenario_provenance.py"),
]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def add_file(entries: dict[str, dict[str, object]], repo_path: str) -> None:
    path = REPO / repo_path
    if not path.is_file():
        raise SystemExit(f"missing manifest source: {path}")
    entries[repo_path] = {
        "sha256": sha256(path),
        "bytes": path.stat().st_size,
    }


def main() -> None:
    entries: dict[str, dict[str, object]] = {}

    for name in ["best_model.cbm", "best_report.json", "README.md"]:
        add_file(entries, f"tooling/models/improvement/baseline/{name}")

    add_file(entries, "tooling/models/improvement/calibration_artifact.json")

    for sub in ["summary.json", "collusion_grids.json"]:
        add_file(entries, f"tooling/models/improvement/versions/{sub}")
    for version_id in VERSION_IDS:
        version_dir = HERE / "versions" / version_id
        for path in sorted(version_dir.rglob("*")):
            if not path.is_file() or path.suffix == ".npy":
                continue
            add_file(entries, path.relative_to(REPO).as_posix())

    for path in sorted((HERE / "configs").glob("*.json")):
        add_file(entries, path.relative_to(REPO).as_posix())

    for repo_path, _staged_name in EXPORTS:
        add_file(entries, repo_path)

    add_file(entries, "tooling/models/improvement/FINAL_REPORT.md")
    add_file(entries, "tooling/models/improvement/BENCHMARK_RESEARCH.md")
    add_file(entries, "tooling/models/improvement/README.md")
    add_file(entries, "docs/trustpay/FRAUD-DETECTION.md")
    add_file(entries, "docs/trustpay/fraud-evaluation.json")
    add_file(
        entries,
        "packages/services/src/risk/fraud/artifacts/trustpay-fraud-catboost.json",
    )
    add_file(
        entries,
        "packages/services/src/risk/fraud/artifacts/trustpay-fraud-calibration.json",
    )
    add_file(
        entries,
        "packages/services/tests/fixtures/catboost-golden.json",
    )

    manifest = {
        "name": "trustpay-fraud-catboost",
        "modelVersion": "trustpay-fraud-catboost/2026-12-15-v3-grid",
        "primaryVersion": "v3_grid",
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "note": (
            "Frozen artifacts and reports from the validation-only improvement "
            "protocol; test labels and .npy score arrays are not included. "
            "The strict scenario-provenance ablation (v3_strict_noscenario) is "
            "the true no-scenario result; v3_partial_noscenario is a partial "
            "operational ablation and is not the honest no-scenario baseline."
        ),
        "files": entries,
    }
    OUT.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT} with {len(entries)} files")


if __name__ == "__main__":
    main()
