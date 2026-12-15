"""Export a trained TrustPay CatBoost model into the TypeScript serving bundle.

The web app must score QR payments in-process (Bun/Next), so the CatBoost
model is exported as data and evaluated by a small, dependency-free runtime in
`packages/services/src/risk/fraud/catboost-runtime.ts`.

The improved validation-selected model uses CatBoost's Depthwise grow policy
(non-symmetric binary trees). CatBoost's Python-export format only supports
oblivious trees, so this exporter reads the model's own JSON export
(`save_model(..., format="json")`) and writes compact binary-tree nodes plus
the exact CTR tables, feature layout, and serving metadata. The TypeScript
runtime still understands the legacy oblivious schema for the hand-computed
explanation fixtures.

Run from the repository root (needs `pandas` and `numpy`; CatBoost itself is
not needed because the model JSON/CNB pair is already generated):

    python tooling/models/catboost/export_serving_bundle.py \
      --version-dir tooling/models/improvement/versions/v3_grid \
      --no-scenario-report tooling/models/improvement/versions/v3_strict_noscenario/report.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = Path("/kaggle/working")
DEFAULT_VERSION_DIR = REPO_ROOT / "tooling" / "models" / "improvement" / "versions" / "v3_grid"
DEFAULT_DATA = REPO_ROOT / "tooling" / "models" / "evaluation" / "data" / "processed" / "qr_payments_algeria.parquet"
DEFAULT_CAT_HASHES = HERE / "cat_feature_hashes.json"
DEFAULT_OUT = REPO_ROOT / "packages" / "services" / "src" / "risk" / "fraud" / "artifacts"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def channel_stats(data_path: Path) -> dict[str, dict[str, float]]:
    """Train-split mean/std of log1p(amount) per channel, as used in training."""
    import numpy as np
    import pandas as pd

    df = pd.read_parquet(data_path, columns=["split", "channel", "amount_dzd"])
    train = df[df["split"] == "train"]
    amount_log = np.log1p(train["amount_dzd"]).astype("float32")
    stats = amount_log.groupby(train["channel"]).agg(["mean", "std"])
    return {
        str(channel): {"mean": float(row["mean"]), "std": float(row["std"])}
        for channel, row in stats.iterrows()
    }


def categorical_values(data_path: Path, cat_names: list[str]) -> dict[str, list[str]]:
    import pandas as pd

    df = pd.read_parquet(data_path, columns=cat_names)
    return {
        name: sorted(str(value) for value in df[name].astype(str).unique())
        for name in cat_names
    }


def load_cat_hashes(path: Path) -> dict[str, int]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    hashes = {str(key): int(value) for key, value in raw.items()}
    if not hashes:
        raise SystemExit(f"empty categorical hash map: {path}")
    return hashes


def feature_layout_from_json(
    features_info: dict,
    configured_features: list[str] | None,
) -> tuple[list[str], list[str], list[str], dict[int, int], dict[int, int]]:
    entries = []
    for feature in features_info["float_features"]:
        entries.append(
            (
                int(feature["flat_feature_index"]),
                "float",
                str(feature["feature_id"]),
                int(feature["feature_index"]),
            )
        )
    for feature in features_info["categorical_features"]:
        entries.append(
            (
                int(feature["flat_feature_index"]),
                "cat",
                str(feature["feature_id"]),
                int(feature["feature_index"]),
            )
        )
    entries.sort(key=lambda row: row[0])
    flat_positions = [row[0] for row in entries]
    if flat_positions != list(range(len(entries))):
        raise SystemExit(f"non-contiguous flat feature indexes in model JSON: {flat_positions}")
    feature_order = [row[2] for row in entries]
    if configured_features is not None and feature_order != list(configured_features):
        raise SystemExit(
            "model JSON feature order differs from config features:\n"
            f"  json:   {feature_order}\n  config: {configured_features}"
        )
    if len(set(feature_order)) != len(feature_order):
        raise SystemExit("duplicate feature ids in model JSON")

    float_entries = sorted((row for row in entries if row[1] == "float"), key=lambda row: row[0])
    cat_entries = sorted((row for row in entries if row[1] == "cat"), key=lambda row: row[0])
    float_names = [row[2] for row in float_entries]
    cat_names = [row[2] for row in cat_entries]
    float_map = {row[3]: index for index, row in enumerate(float_entries)}
    cat_map = {row[3]: index for index, row in enumerate(cat_entries)}
    return feature_order, float_names, cat_names, float_map, cat_map


def normalize_ctr_defs(
    raw_ctrs: list[dict],
    cat_map: dict[int, int],
    raw_ctr_data: dict[str, dict],
) -> list[dict]:
    defs = []
    for ctr in raw_ctrs:
        elements = ctr.get("elements", [])
        if not elements:
            raise SystemExit(f"CTR definition has no elements: {ctr}")
        cat_indexes = []
        for element in elements:
            if element.get("combination_element") != "cat_feature_value":
                raise SystemExit(
                    "unsupported CTR combination element in model JSON: "
                    f"{element.get('combination_element')!r}"
                )
            cat_indexes.append(cat_map[int(element["cat_feature_index"])])
        ctr_type = str(ctr["ctr_type"])
        if ctr_type not in ("Borders", "Counter", "FeatureFreq"):
            raise SystemExit(f"unsupported CTR type in model JSON: {ctr_type}")
        identifier = str(ctr["identifier"])
        if identifier not in raw_ctr_data:
            raise SystemExit(f"missing CTR table for definition: {identifier}")
        prior_denominator = ctr.get("prior_denomerator", ctr.get("prior_denominator", 1.0))
        defs.append(
            {
                "identifier": identifier,
                "ctrType": ctr_type,
                "catFeatureIndexes": cat_indexes,
                "priorNumerator": float(ctr.get("prior_numerator", 0.0)),
                "priorDenominator": float(prior_denominator),
                "shift": float(ctr.get("shift", 0.0)),
                "scale": float(ctr.get("scale", 1.0)),
                "targetBorderIndex": int(ctr.get("target_border_idx", 0)),
            }
        )
    return defs


def normalize_ctr_tables(raw_ctr_data: dict[str, dict]) -> dict[str, dict]:
    tables: dict[str, dict] = {}
    for identifier, table in raw_ctr_data.items():
        stride = int(table["hash_stride"])
        if stride not in (2, 3):
            raise SystemExit(f"unexpected CTR hash_stride={stride} for {identifier}")
        hash_map = table["hash_map"]
        if len(hash_map) % stride != 0:
            raise SystemExit(f"CTR hash_map length is not a multiple of stride for {identifier}")
        rows: dict[str, list[int]] = {}
        for offset in range(0, len(hash_map), stride):
            key = str(hash_map[offset])
            values = [int(value) for value in hash_map[offset + 1 : offset + stride]]
            if len(values) != stride - 1:
                raise SystemExit(f"malformed CTR row for {identifier} at offset {offset}")
            rows[key] = values
        tables[str(identifier)] = {
            "counterDenominator": int(table.get("counter_denominator", 0)),
            "rows": rows,
        }
    return tables


def convert_tree(
    node: dict,
    float_map: dict[int, int],
    cat_map: dict[int, int],
    ctr_offsets: list[tuple[int, int]],
    ctr_borders: list[list[float]],
    ctr_base: int,
) -> float | list:
    if "split" not in node:
        return float(node["value"])
    split = node["split"]
    split_type = split["split_type"]
    # Tuple layout: [splitType, featureIndex, borderOrHashValue, falseChild, trueChild]
    # splitType: 0=FloatFeature, 1=OneHotFeature, 2=OnlineCtr.
    if split_type == "FloatFeature":
        encoded: list = [
            0,
            float_map[int(split["float_feature_index"])],
            float(split["border"]),
        ]
    elif split_type == "OneHotFeature":
        encoded = [
            1,
            cat_map[int(split["cat_feature_index"])],
            int(split["value"]),
        ]
    elif split_type == "OnlineCtr":
        offset = int(split["split_index"]) - ctr_base
        if offset < 0:
            raise SystemExit(f"OnlineCtr split index below CTR base: {split}")
        matched = None
        for ctr_index, (start, end) in enumerate(ctr_offsets):
            if start <= offset < end:
                matched = (ctr_index, offset - start)
                break
        if matched is None:
            raise SystemExit(
                "OnlineCtr split index outside known CTR borders: "
                f"split_index={split['split_index']} base={ctr_base}"
            )
        ctr_index, border_index = matched
        expected_border = float(ctr_borders[ctr_index][border_index])
        observed_border = float(split["border"])
        if abs(expected_border - observed_border) > 1e-5 * max(1.0, abs(expected_border)):
            raise SystemExit(
                "OnlineCtr split border disagrees with its CTR definition border: "
                f"split={split} expected={expected_border}"
            )
        encoded = [2, ctr_index, observed_border]
    else:
        raise SystemExit(f"unsupported split_type in model JSON: {split_type}")

    left = convert_tree(node["left"], float_map, cat_map, ctr_offsets, ctr_borders, ctr_base)
    right = convert_tree(node["right"], float_map, cat_map, ctr_offsets, ctr_borders, ctr_base)
    return [*encoded, left, right]


def build_evaluation_summary(
    report: dict,
    strict_report: dict,
    model_version: str,
) -> dict:
    primary = report["primary"]["train_only"]
    policies = primary["policies"]
    thresholds = {
        "review": float(policies["best_f2"]["thr"]),
        "block": float(policies["precision_95"]["thr"]),
    }
    if not (0.0 < thresholds["review"] < thresholds["block"] < 1.0):
        raise SystemExit(
            f"invalid validation thresholds: review={thresholds['review']} block={thresholds['block']}"
        )
    refit = report["primary"].get("refit")
    if refit is None:
        raise SystemExit("primary report is missing the refit evaluation")
    strict_mean = float(strict_report["aggregate"]["train_only"]["test_pr_auc"]["mean"])
    return {
        "modelVersion": model_version,
        "seeds": [int(seed) for seed in report["seeds"]],
        "thresholds": thresholds,
        "policyNotes": {
            "review": "F2-optimal threshold on validation (favours recall over precision).",
            "block": "Smallest validation threshold reaching >=95% precision.",
        },
        "publishedTestPrAuc": float(primary["test"]["pr_auc"]),
        "publishedTestAuc": float(primary["test"]["roc_auc"]),
        "refitTestPrAuc": float(refit["test"]["pr_auc"]),
        "noScenarioTestPrAuc": strict_mean,
        "fiveSeedTestPrAuc": float(report["aggregate"]["train_only"]["test_pr_auc"]["mean"]),
        "fiveSeedRefitTestPrAuc": float(report["aggregate"]["refit"]["test_pr_auc"]["mean"]),
        "caveat": (
            "Trained on a calibrated simulation. The full 48-feature model uses scenario-generated "
            "and scenario-derived fields (including the train-fitted collusion amount lattice), so "
            "its ~0.96 PR-AUC is an optimistic ceiling. The published no-scenario number is the "
            "strict scenario-provenance ablation (near chance in this simulation), not a deployable "
            "model; the partial ablation that drops only named scenario columns is optimistic too."
        ),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--version-dir", type=Path, default=DEFAULT_VERSION_DIR)
    ap.add_argument("--data", type=Path, default=DEFAULT_DATA)
    ap.add_argument("--cat-hashes", type=Path, default=DEFAULT_CAT_HASHES)
    ap.add_argument("--no-scenario-report", type=Path, default=None)
    ap.add_argument("--model-version", default="trustpay-fraud-catboost/2026-12-15-v3-grid")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT / "trustpay-fraud-catboost.json")
    args = ap.parse_args()

    version_dir = args.version_dir.resolve()
    model_json_path = version_dir / "model.json"
    model_cbm_path = version_dir / "model.cbm"
    config_path = version_dir / "config.json"
    report_path = version_dir / "report.json"
    for path in (model_json_path, model_cbm_path, config_path, report_path):
        if not path.exists():
            raise SystemExit(f"missing required artifact: {path}")
    strict_report_path = args.no_scenario_report
    if strict_report_path is None:
        strict_report_path = version_dir.parent / "v3_strict_noscenario" / "report.json"
    if not strict_report_path.exists():
        raise SystemExit(
            f"missing strict no-scenario report {strict_report_path}; pass --no-scenario-report"
        )

    config = json.loads(config_path.read_text(encoding="utf-8"))
    report = json.loads(report_path.read_text(encoding="utf-8"))
    strict_report = json.loads(strict_report_path.read_text(encoding="utf-8"))
    raw_model = json.loads(model_json_path.read_text(encoding="utf-8"))
    features_info = raw_model["features_info"]

    feature_order, float_names, cat_names, float_map, cat_map = feature_layout_from_json(
        features_info, config.get("features")
    )
    cat_hashes = load_cat_hashes(args.cat_hashes)
    cat_values = categorical_values(args.data, cat_names)
    missing_categories = sorted(
        {
            value
            for values in cat_values.values()
            for value in values
            if value not in cat_hashes
        }
    )
    if missing_categories:
        raise SystemExit(
            "categorical values without a CatBoost hash "
            f"(serving would silently use the unknown bucket): {missing_categories}"
        )

    raw_ctrs = features_info["ctrs"]
    ctr_borders = [list(ctr.get("borders", [])) for ctr in raw_ctrs]
    ctr_offsets: list[tuple[int, int]] = []
    cursor = 0
    for borders in ctr_borders:
        ctr_offsets.append((cursor, cursor + len(borders)))
        cursor += len(borders)
    ctr_base = sum(len(feature.get("borders", [])) for feature in features_info["float_features"]) + sum(
        len(feature.get("values", [])) for feature in features_info["categorical_features"]
    )
    ctr_defs = normalize_ctr_defs(raw_ctrs, cat_map, raw_model["ctr_data"])
    ctr_tables = normalize_ctr_tables(raw_model["ctr_data"])
    trees = [
        convert_tree(tree, float_map, cat_map, ctr_offsets, ctr_borders, ctr_base)
        for tree in raw_model["trees"]
    ]
    if len(trees) != len(raw_model["trees"]):
        raise SystemExit("tree count mismatch during conversion")

    scale_and_bias = raw_model["scale_and_bias"]
    scale = float(scale_and_bias[0])
    biases = scale_and_bias[1]
    if len(biases) != 1:
        raise SystemExit(f"expected a single binary-class bias, got {biases!r}")
    bias = float(biases[0])

    # Sanity-check the split tuples we just emitted.
    max_float = len(float_names)
    max_cat = len(cat_names)
    max_ctr = len(ctr_defs)

    def validate_node(node: float | list) -> None:
        if not isinstance(node, list):
            return
        if len(node) != 5:
            raise SystemExit(f"malformed converted tree node: {node}")
        split_type, feature_index = int(node[0]), int(node[1])
        if split_type == 0 and not 0 <= feature_index < max_float:
            raise SystemExit(f"float split index out of range: {node[:3]}")
        if split_type == 1 and not 0 <= feature_index < max_cat:
            raise SystemExit(f"cat split index out of range: {node[:3]}")
        if split_type == 2 and not 0 <= feature_index < max_ctr:
            raise SystemExit(f"ctr split index out of range: {node[:3]}")
        validate_node(node[3])
        validate_node(node[4])

    for tree in trees:
        validate_node(tree)

    if set(str(identifier) for identifier in raw_model["ctr_data"]) != set(
        str(identifier) for identifier in ctr_tables
    ):
        raise SystemExit("CTR table identifier mismatch")

    bundle = {
        "metadata": {
            "name": "trustpay-fraud-catboost",
            "algorithm": "CatBoost",
            "format": "catboost json-trees v2",
            "trainedOn": "simulated Algerian QR-payment dataset (qr_payments_algeria.parquet)",
            "note": (
                "Simulated data. Scenario-generated features make PR-AUC optimistic; "
                "strict and partial no-scenario ablations are reported separately."
            ),
            "modelVersion": args.model_version,
            "sourceModel": f"versions/{version_dir.name}/model.cbm",
            "sourceModelSha256": sha256_file(model_cbm_path),
            "referenceExport": f"versions/{version_dir.name}/model.json",
            "trainingProtocol": (
                "Frozen validation-selected candidate evaluated once on the held-out test split; "
                "served artifact is the primary train-only seed-42 model with validation-only "
                "thresholds."
            ),
        },
        "model": {
            "treeFormat": "binary-json",
            "treeCount": len(trees),
            "scale": scale,
            "bias": bias,
            "floatFeatureCount": len(float_names),
            "catFeatureCount": len(cat_names),
            "catFeaturesHashes": cat_hashes,
            "unknownCatHash": 0x7FFF_FFFF,
            "ctrs": ctr_defs,
            "ctrData": ctr_tables,
            "trees": trees,
        },
        "pipeline": {
            "featureOrder": feature_order,
            "floatFeatureNames": float_names,
            "catFeatureNames": cat_names,
            "catFeatureValues": cat_values,
            "channelAmountLogStats": channel_stats(args.data),
            "collusionGridConstants": report.get("collusion_grid_constants", {}),
            **build_evaluation_summary(report, strict_report, args.model_version),
        },
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(bundle, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {args.out} ({args.out.stat().st_size / 1024:.0f} KiB)")
    print(
        f"features={len(feature_order)} floats={len(float_names)} cats={len(cat_names)} "
        f"trees={len(trees)} ctrs={len(ctr_defs)} ctr_tables={len(ctr_tables)}"
    )


if __name__ == "__main__":
    main()
