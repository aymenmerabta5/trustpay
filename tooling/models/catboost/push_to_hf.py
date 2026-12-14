"""Upload the CatBoost fraud model bundle to a Hugging Face Hub repo.

Usage:
  python push_to_hf.py --repo-id <user-or-org>/<repo-name> [--private]

Reads the token from HF_TOKEN (or an existing `hf auth login` session).
"""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path

from huggingface_hub import HfApi

HERE = Path(__file__).resolve().parent
BUNDLE = HERE / "hf_upload"
ARTIFACTS = HERE / "runs"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo-id", required=True, help="e.g. yourname/trustpay-fraud-catboost")
    ap.add_argument("--private", action="store_true")
    args = ap.parse_args()

    BUNDLE.mkdir(exist_ok=True)
    for src, dst in [
        (ARTIFACTS / "best_model.cbm", BUNDLE / "best_model.cbm"),
        (ARTIFACTS / "best_report.json", BUNDLE / "best_report.json"),
        (ARTIFACTS / "best_feature_importance.csv", BUNDLE / "best_feature_importance.csv"),
        (ARTIFACTS / "metrics.jsonl", BUNDLE / "metrics.jsonl"),
        (HERE / "train_catboost.py", BUNDLE / "train_catboost.py"),
    ]:
        if src.exists():
            shutil.copy2(src, dst)

    api = HfApi()
    url = api.create_repo(repo_id=args.repo_id, repo_type="model",
                         private=args.private, exist_ok=True)
    api.upload_folder(folder_path=str(BUNDLE), repo_id=args.repo_id, repo_type="model",
                      commit_message="CatBoost QR-payment fraud detector (simulated Algerian dataset)")
    print(f"pushed {BUNDLE} -> {url}")


if __name__ == "__main__":
    main()
