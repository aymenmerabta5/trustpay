"""Upload the frozen CatBoost fraud model package to Hugging Face Hub.

Stages the final v3_grid model, validation-only calibration artifact, reports,
frozen versions (v2_ratios, v3_grid, partial and strict ablations), baseline
archive, configs, scripts, docs and SHA-256 manifest from the repository and
uploads them to a model repo. Score ``.npy`` arrays and test labels are never
copied.

Usage:
  python push_to_hf.py --repo-id aymenmerabta12/trustpay-fraud-catboost
  python push_to_hf.py --repo-id aymenmerabta12/trustpay-fraud-catboost --dry-run

Reads the token from HF_TOKEN, HUGGINGFACE_HUB_TOKEN, an existing
``hf auth login`` session, or ``~/.cache/huggingface/token``. The token is
never printed.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import sys
import tempfile
from pathlib import Path

from huggingface_hub import CommitOperationDelete, HfApi

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
IMPROVEMENT = HERE.parent / "improvement"
VERSIONS = IMPROVEMENT / "versions"
VERSION_IDS = [
    "v2_ratios",
    "v3_grid",
    "v3_partial_noscenario",
    "v3_strict_noscenario",
]
LEGACY_TOP_LEVEL = ["metrics.jsonl", "train_catboost.py"]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def resolve_token() -> str | None:
    for name in ("HF_TOKEN", "HUGGINGFACE_HUB_TOKEN"):
        value = os.environ.get(name)
        if value and value.strip():
            return value.strip()
    try:
        from huggingface_hub import get_token

        token = get_token()
        if token:
            return token
    except Exception:
        pass
    token_path = Path.home() / ".cache" / "huggingface" / "token"
    if token_path.is_file():
        value = token_path.read_text(encoding="utf-8").strip()
        if value:
            return value
    return None


def stage_package(stage: Path) -> list[dict[str, object]]:
    """Populate the upload folder and return the staged file manifest."""

    def copy_file(src: Path, dest_rel: str) -> None:
        if not src.is_file():
            raise SystemExit(f"missing source for HF upload: {src}")
        dest = stage / dest_rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dest)

    # Top-level canonical files (compatible with the previous baseline names).
    copy_file(HERE / "hf_upload" / "README.md", "README.md")
    v3 = VERSIONS / "v3_grid"
    copy_file(v3 / "model.cbm", "best_model.cbm")
    copy_file(v3 / "model.json", "best_model.json")
    copy_file(v3 / "report.json", "best_report.json")
    copy_file(v3 / "feature_importance.csv", "best_feature_importance.csv")
    copy_file(v3 / "config.json", "model_config.json")
    copy_file(IMPROVEMENT / "calibration_artifact.json", "calibration_artifact.json")
    copy_file(
        REPO / "packages/services/src/risk/fraud/artifacts/trustpay-fraud-catboost.json",
        "serving_bundle.json",
    )
    copy_file(IMPROVEMENT / "FINAL_REPORT.md", "FINAL_REPORT.md")
    copy_file(IMPROVEMENT / "manifest.json", "manifest.json")

    # Docs and configs.
    copy_file(IMPROVEMENT / "BENCHMARK_RESEARCH.md", "docs/BENCHMARK_RESEARCH.md")
    copy_file(REPO / "docs/trustpay/FRAUD-DETECTION.md", "docs/FRAUD-DETECTION.md")
    copy_file(REPO / "docs/trustpay/fraud-evaluation.json", "docs/fraud-evaluation.json")
    for path in sorted((IMPROVEMENT / "configs").glob("*.json")):
        copy_file(path, f"configs/{path.name}")

    # Frozen final versions, without local scratch score arrays.
    copy_file(VERSIONS / "summary.json", "versions/summary.json")
    copy_file(VERSIONS / "collusion_grids.json", "versions/collusion_grids.json")
    for version_id in VERSION_IDS:
        version_dir = VERSIONS / version_id
        for path in sorted(version_dir.rglob("*")):
            if not path.is_file() or path.suffix == ".npy":
                continue
            copy_file(path, f"versions/{path.relative_to(VERSIONS).as_posix()}")

    # Archived published baseline (old top-level files moved under baseline/).
    copy_file(IMPROVEMENT / "baseline" / "best_model.cbm", "baseline/best_model.cbm")
    copy_file(IMPROVEMENT / "baseline" / "best_report.json", "baseline/best_report.json")
    copy_file(IMPROVEMENT / "baseline" / "README.md", "baseline/README.md")
    for name in (
        "best_feature_importance.csv",
        "metrics.jsonl",
        "train_catboost.py",
    ):
        src = HERE / "hf_upload" / name
        if src.is_file():
            copy_file(src, f"baseline/{name}")

    # Final training/eval/export/report scripts.
    script_sources = [
        (IMPROVEMENT / "final_holdout_eval.py", "scripts/final_holdout_eval.py"),
        (IMPROVEMENT / "calibrate_serving.py", "scripts/calibrate_serving.py"),
        (IMPROVEMENT / "harness.py", "scripts/harness.py"),
        (IMPROVEMENT / "run_experiments.py", "scripts/run_experiments.py"),
        (IMPROVEMENT / "temporal_validation.py", "scripts/temporal_validation.py"),
        (IMPROVEMENT / "make_manifest.py", "scripts/make_manifest.py"),
        (HERE / "export_serving_bundle.py", "scripts/export_serving_bundle.py"),
        (HERE / "make_golden_fixture.py", "scripts/make_golden_fixture.py"),
        (HERE / "c1_report.py", "scripts/c1_report.py"),
        (HERE / "push_to_hf.py", "scripts/push_to_hf.py"),
        (HERE / "cat_feature_hashes.json", "scripts/cat_feature_hashes.json"),
        (
            HERE.parent / "evaluation" / "scenario_provenance.py",
            "scripts/scenario_provenance.py",
        ),
    ]
    for src, dest_rel in script_sources:
        copy_file(src, dest_rel)

    files = []
    for path in sorted(stage.rglob("*")):
        if path.is_file():
            files.append(
                {
                    "path": path.relative_to(stage).as_posix(),
                    "bytes": path.stat().st_size,
                    "sha256": sha256(path),
                }
            )
    return files


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo-id", required=True, help="e.g. yourname/trustpay-fraud-catboost")
    ap.add_argument("--private", action="store_true")
    ap.add_argument("--dry-run", action="store_true", help="stage and list files without uploading")
    ap.add_argument(
        "--stage-dir",
        type=Path,
        default=None,
        help="optional empty directory for the staged package (kept after run)",
    )
    ap.add_argument(
        "--no-verify",
        action="store_true",
        help="skip downloading remote files to verify SHA-256 hashes",
    )
    args = ap.parse_args()

    auto_stage = args.stage_dir is None
    stage = Path(tempfile.mkdtemp(prefix="trustpay-hf-upload-")) if auto_stage else args.stage_dir.resolve()
    if not auto_stage:
        if stage.exists() and any(stage.iterdir()):
            raise SystemExit(f"stage directory must be empty: {stage}")
        stage.mkdir(parents=True, exist_ok=True)

    try:
        files = stage_package(stage)
        total_bytes = sum(int(f["bytes"]) for f in files)
        print(f"staged {len(files)} files ({total_bytes:,} bytes) in {stage}")
        if args.dry_run:
            for entry in files:
                print(f"{entry['sha256']}  {entry['bytes']:>9}  {entry['path']}")
            print("dry run: no upload performed")
            return

        token = resolve_token()
        if not token:
            raise SystemExit(
                "no Hugging Face token found (set HF_TOKEN or run `hf auth login`)"
            )
        api = HfApi(token=token)
        try:
            whoami = api.whoami()
            print(f"authenticated as {whoami.get('name')}")
        except Exception as exc:
            raise SystemExit(f"authentication failed: {type(exc).__name__}") from exc

        url = api.create_repo(
            repo_id=args.repo_id,
            repo_type="model",
            private=args.private,
            exist_ok=True,
        )
        api.upload_folder(
            folder_path=str(stage),
            repo_id=args.repo_id,
            repo_type="model",
            commit_message=(
                "Upload validated 48-feature v3_grid fraud model, calibration, "
                "strict no-scenario ablation, versioned artifacts and reports"
            ),
        )

        # Move legacy top-level baseline logs/script under baseline/ (uploaded above).
        staged_paths = {str(f["path"]) for f in files}
        remote_files = set(
            api.list_repo_files(repo_id=args.repo_id, repo_type="model")
        )
        removals = [
            name
            for name in LEGACY_TOP_LEVEL
            if name in remote_files and name not in staged_paths
        ]
        if removals:
            api.create_commit(
                repo_id=args.repo_id,
                repo_type="model",
                commit_message="Archive legacy top-level baseline files under baseline/",
                operations=[
                    CommitOperationDelete(path_in_repo=name, is_folder=False)
                    for name in removals
                ],
            )
            print(f"removed legacy top-level files: {', '.join(removals)}")

        remote_files = set(
            api.list_repo_files(repo_id=args.repo_id, repo_type="model")
        )
        missing = sorted(staged_paths - remote_files)
        if missing:
            raise SystemExit(f"upload incomplete; missing remote files: {missing[:10]}")
        print(f"remote repo has {len(remote_files)} files; uploaded {url}")

        if not args.no_verify:
            from huggingface_hub import snapshot_download

            with tempfile.TemporaryDirectory(prefix="trustpay-hf-verify-") as verify_dir:
                snapshot_download(
                    repo_id=args.repo_id,
                    repo_type="model",
                    local_dir=verify_dir,
                    token=token,
                )
                mismatches = []
                for entry in files:
                    remote_path = Path(verify_dir) / str(entry["path"])
                    if not remote_path.is_file():
                        mismatches.append(f"missing {entry['path']}")
                        continue
                    if sha256(remote_path) != entry["sha256"]:
                        mismatches.append(f"hash mismatch {entry['path']}")
                if mismatches:
                    raise SystemExit(
                        "remote verification failed:\n" + "\n".join(mismatches[:20])
                    )
                print(f"verified SHA-256 for all {len(files)} uploaded files")
    finally:
        if auto_stage:
            shutil.rmtree(stage, ignore_errors=True)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
