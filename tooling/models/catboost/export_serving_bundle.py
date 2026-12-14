"""Export the trained CatBoost fraud model into the TypeScript serving bundle.

The web app must score QR payments in-process (Bun/Next), so the CatBoost
model is exported as data and evaluated by a small, dependency-free runtime in
`packages/services/src/risk/fraud/`.

The source of truth for inference semantics is CatBoost's own Python export
(`save_model(..., format="python")`), which is generated from the exact trained
model. This script imports that generated module, extracts its tables, and
writes a compact JSON bundle. `catboost-runtime.ts` mirrors the generated
`apply_catboost_model` function line for line.

Run from this directory (needs `catboost`, `pandas`, `scikit-learn`):

    python export_serving_bundle.py
"""
from __future__ import annotations

import importlib.util
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODEL = ROOT / "runs" / "best_model.cbm"
EXPORT = ROOT / "runs" / "best_model_export.py"
DATA = ROOT.parent / "evaluation" / "data" / "processed" / "qr_payments_algeria.parquet"
EVAL = ROOT.parent / "evaluation" / "runs" / "eval_catboost.json"
OUT = ROOT.parents[2] / "packages" / "services" / "src" / "risk" / "fraud" / "artifacts"


def load_export():
    if not EXPORT.exists():
        # The reference export is a generated intermediate (gitignored); rebuild
        # it from the trained model so this script stays reproducible.
        from catboost import CatBoostClassifier, Pool
        from train_catboost import build_features, load_frame, select

        model = CatBoostClassifier()
        model.load_model(str(MODEL))
        df = load_frame()
        x_all, groups = build_features(df)
        x, cats = select(x_all, groups, {"core", "engineered", "scenario"})
        train = df["split"] == "train"
        pool = Pool(x[train], df.loc[train, "is_fraud"].astype("int8"), cat_features=cats)
        model.save_model(str(EXPORT), format="python", pool=pool)
        print(f"regenerated {EXPORT} from {MODEL.name}")
    spec = importlib.util.spec_from_file_location("catboost_export", EXPORT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def channel_stats() -> dict[str, dict[str, float]]:
    """Train-split mean/std of log1p(amount) per channel, as used in training."""
    import numpy as np
    import pandas as pd

    df = pd.read_parquet(DATA)
    train = df[df["split"] == "train"]
    # Same dtype as training (`load_frame` casts amount_log to float32).
    amount_log = np.log1p(train["amount_dzd"]).astype("float32")
    stats = amount_log.groupby(train["channel"]).agg(["mean", "std"])
    return {
        str(channel): {"mean": float(row["mean"]), "std": float(row["std"])}
        for channel, row in stats.iterrows()
    }


def feature_layout():
    """Training column order for the winning feature set (core+engineered+scenario)."""
    from train_catboost import CAT_COLS, build_features, load_frame, select

    df = load_frame()
    x_all, groups = build_features(df)
    x, cats = select(x_all, groups, {"core", "engineered", "scenario"})
    order = [str(c) for c in x.columns]
    cat_values = {str(name): sorted(str(v) for v in df[name].unique()) for name in CAT_COLS}
    return order, [str(c) for c in cats], len([c for c in order if c not in cats]), cat_values


def evaluation_summary() -> dict:
    if not EVAL.exists():
        raise SystemExit(
            f"missing evaluation report {EVAL}: the serving bundle must publish the "
            "review/block thresholds, otherwise scoring crashes. Run the CatBoost "
            "evaluation first (or restore the report)."
        )
    report = json.loads(EVAL.read_text(encoding="utf-8"))
    published = report.get("published", {})
    summary = report.get("summary", {})
    thresholds = {
        "review": published.get("policies", {}).get("review", {}).get("thr"),
        "block": published.get("policies", {}).get("block", {}).get("thr"),
    }
    missing = [
        name
        for name, value in thresholds.items()
        if not isinstance(value, (int, float)) or isinstance(value, bool)
    ]
    if missing:
        raise SystemExit(
            f"incomplete evaluation report {EVAL}: missing numeric "
            f"{', '.join(missing)} threshold(s) under published.policies. "
            "Refusing to write a bundle that cannot score payments."
        )
    if not 0 < thresholds["review"] < thresholds["block"] < 1:
        raise SystemExit(
            f"invalid thresholds in {EVAL}: expected 0 < review < block < 1, got "
            f"review={thresholds['review']} block={thresholds['block']}"
        )
    return {
        "modelVersion": "trustpay-fraud-catboost/2026-12-14",
        "seeds": report.get("seeds", []),
        "thresholds": thresholds,
        "policyNotes": {
            "review": "F2-optimal threshold on validation (favours recall over precision).",
            "block": "Smallest validation threshold reaching >=95% precision.",
        },
        "publishedTestPrAuc": published.get("test", {}).get("ap"),
        "publishedTestAuc": published.get("test", {}).get("auc"),
        "refitTestPrAuc": summary.get("refit", {}).get("test_ap", {}).get("mean"),
        "noScenarioTestPrAuc": summary.get("no_scenario", {}).get("test_ap", {}).get("mean"),
        "caveat": (
            "Trained on a calibrated simulation. device_is_new and the *_1h velocity "
            "features are scenario-generated, so PR-AUC with them enabled is optimistic; "
            "the no-scenario number is the honest production expectation."
        ),
    }


def normalize_hash_key(key: str) -> str:
    """CatBoost's Python exporter writes non-ASCII cat values as raw UTF-8 bytes.

    Importing the generated module turns 'Sétif' into the mojibake 'SÃ©tif';
    this restores the original string so it matches the dataset values.
    """
    if "\\x" in key:
        key = key.encode("latin-1", "backslashreplace").decode("unicode_escape")
    try:
        return key.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return key


def main() -> None:
    exp = load_export()
    model = exp.catboost_model

    ctr_data: dict[str, dict] = {}
    for base_hash, table in model.model_ctrs.ctr_data.learn_ctrs.items():
        ctr_data[str(base_hash)] = {
            "counterDenominator": table.counter_denominator,
            "targetClassesCount": table.target_classes_count,
            "indexHashViewer": {str(k): int(v) for k, v in table.index_hash_viewer.items()},
            "ctrTotal": [int(v) for v in table.ctr_total],
            "ctrMeanHistory": [
                {"sum": float(m.sum), "count": int(m.count)} for m in table.ctr_mean_history
            ],
        }

    compressed = []
    for group in model.model_ctrs.compressed_model_ctrs:
        compressed.append(
            {
                "catFeatureIndexes": [int(v) for v in group.projection.transposed_cat_feature_indexes],
                "binarizedIndexes": [
                    {
                        "binIndex": int(item.bin_index),
                        "checkValueEqual": bool(item.check_value_equal),
                        "value": float(item.value) if not item.check_value_equal else int(item.value),
                    }
                    for item in group.projection.binarized_indexes
                ],
                "ctrs": [
                    {
                        "baseHash": str(ctr.base_hash),
                        "ctrType": ctr.base_ctr_type,
                        "targetBorderIndex": int(ctr.target_border_idx),
                        "priorNumerator": float(ctr.prior_num),
                        "priorDenominator": float(ctr.prior_denom),
                        "shift": float(ctr.shift),
                        "scale": float(ctr.scale),
                    }
                    for ctr in group.model_ctrs
                ],
            }
        )

    trees = []
    split_offset = 0
    leaf_offset = 0
    for tree_id in range(model.tree_count):
        depth = int(model.tree_depth[tree_id])
        leaf_count = 1 << depth
        trees.append(
            {
                "depth": depth,
                "splitBorder": [int(v) for v in model.tree_split_border[split_offset : split_offset + depth]],
                "splitFeatureIndex": [
                    int(v)
                    for v in model.tree_split_feature_index[split_offset : split_offset + depth]
                ],
                "splitXorMask": [
                    int(v)
                    for v in model.tree_split_xor_mask[split_offset : split_offset + depth]
                ],
                "leafValues": [
                    float(model.leaf_values[leaf_offset + i][0]) for i in range(leaf_count)
                ],
            }
        )
        split_offset += depth
        leaf_offset += leaf_count

    feature_order, cat_names, float_count, cat_values = feature_layout()
    float_names = [name for name in feature_order if name not in cat_names]
    cat_hashes = {normalize_hash_key(str(k)): int(v) for k, v in exp.cat_features_hashes.items()}
    missing_categories = sorted(
        {value for values in cat_values.values() for value in values if value not in cat_hashes}
    )
    if missing_categories:
        raise SystemExit(
            "categorical values without a CatBoost hash "
            f"(serving would silently use the unknown bucket): {missing_categories}"
        )
    source_sha256 = hashlib.sha256(MODEL.read_bytes()).hexdigest()

    bundle = {
        "metadata": {
            "name": "trustpay-fraud-catboost",
            "algorithm": "CatBoost",
            "format": "catboost python-export tables v1",
            "trainedOn": "simulated Algerian QR-payment dataset (qr_payments_algeria.parquet)",
            "note": "Simulated data. Scenario-generated features make PR-AUC optimistic.",
            "sourceModel": "runs/best_model.cbm",
            "sourceModelSha256": source_sha256,
            "referenceExport": "runs/best_model_export.py",
        },
        "model": {
            "treeCount": int(model.tree_count),
            "scale": float(model.scale),
            "biases": [float(b) for b in model.biases],
            "floatFeaturesIndex": [int(v) for v in model.float_features_index],
            "floatFeatureBorders": [
                [float(b) for b in borders] for borders in model.float_feature_borders
            ],
            "catFeaturesIndex": [int(v) for v in model.cat_features_index],
            "catFeaturesHashes": cat_hashes,
            "unknownCatHash": 0x7FFF_FFFF,
            "oneHotCatFeatureIndex": [int(v) for v in model.one_hot_cat_feature_index],
            "oneHotHashValues": [[int(v) for v in row] for row in model.one_hot_hash_values],
            "ctrFeatureBorders": [[float(b) for b in row] for row in model.ctr_feature_borders],
            "compressedModelCtrs": compressed,
            "ctrData": ctr_data,
            "trees": trees,
        },
        "pipeline": {
            "featureOrder": feature_order,
            "floatFeatureNames": float_names,
            "catFeatureNames": cat_names,
            "catFeatureValues": cat_values,
            "channelAmountLogStats": channel_stats(),
            **evaluation_summary(),
        },
    }

    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / "trustpay-fraud-catboost.json"
    target.write_text(json.dumps(bundle, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {target} ({target.stat().st_size / 1024:.0f} KiB)")
    print(f"trees={len(trees)} ctr groups={len(compressed)} ctr tables={len(ctr_data)}")


if __name__ == "__main__":
    main()
