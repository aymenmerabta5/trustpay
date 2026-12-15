"""Write a golden fixture for the TypeScript CatBoost runtime.

Scores a deterministic, diverse sample of validation-split rows with the
selected version's CatBoost model (`model.cbm`) and records the exact training
feature vector, raw margin and pool probability. The TypeScript runtime is
checked against these reference values in
`packages/services/tests/fraud-detection.test.ts` and `fraud-explain.test.ts`.

Only train/validation rows are loaded (through `harness.load_experiment_frame`,
which drops test rows immediately); no test row or label enters this fixture.

Run from `tooling/models/catboost` (needs `catboost`, `numpy`, `pandas`):

    python make_golden_fixture.py
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool

HERE = Path(__file__).resolve().parent
REPO_ROOT = Path("/kaggle/working")
DEFAULT_VERSION_DIR = HERE.parent / "improvement" / "versions" / "v3_grid"
DEFAULT_DATA = HERE.parent / "evaluation" / "data" / "processed" / "qr_payments_algeria.parquet"
DEFAULT_OUT = (
    REPO_ROOT / "packages" / "services" / "tests" / "fixtures" / "catboost-golden.json"
)


def load_harness():
    """Import the validation-only feature harness from the repository layout.

    The remote evaluation workspace keeps `harness.py` beside the script, while
    the repository keeps it under `tooling/models/improvement`.
    """
    for candidate in (HERE.parent / "improvement", HERE, Path.cwd()):
        if (candidate / "harness.py").exists():
            path = str(candidate)
            if path not in sys.path:
                sys.path.insert(0, path)
            import harness  # type: ignore

            return harness
    raise SystemExit("could not locate harness.py for the feature builder")


def json_value(value):
    if hasattr(value, "item"):
        value = value.item()
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def pick_rows(df: pd.DataFrame) -> list[int]:
    """A deterministic, diverse validation sample: channels x outcomes x hard cases."""
    rng = np.random.default_rng(42)
    chosen: list[int] = []
    val = df[df["split"] == "val"]

    def add(frame: pd.DataFrame, n: int) -> None:
        if len(frame) == 0:
            return
        for i in rng.choice(frame.index.to_numpy(), size=min(n, len(frame)), replace=False):
            if int(i) not in chosen:
                chosen.append(int(i))

    for channel in sorted(val["channel"].astype(str).unique()):
        in_channel = val["channel"].astype(str) == channel
        add(val[in_channel & (val["is_fraud"] == 0)], 1)
        add(val[in_channel & (val["is_fraud"] == 1)], 1)
    if "hard_case" in val.columns:
        for case in sorted(val["hard_case"].astype(str).unique()):
            if case != "none":
                add(val[val["hard_case"].astype(str) == case], 1)
    if "fraud_scenario" in val.columns:
        for scenario in sorted(val["fraud_scenario"].astype(str).unique()):
            if scenario == "none":
                continue
            add(val[val["fraud_scenario"].astype(str) == scenario], 1)
    # edge values: max amount, min amount, oldest/newest device
    add(val.nlargest(1, "amount_dzd"), 1)
    add(val.nsmallest(1, "amount_dzd"), 1)
    add(val.nlargest(1, "device_age_days"), 1)
    add(val.nsmallest(1, "device_age_days"), 1)
    return sorted(chosen)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--version-dir", type=Path, default=DEFAULT_VERSION_DIR)
    ap.add_argument("--data", type=Path, default=DEFAULT_DATA)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args()

    version_dir = args.version_dir.resolve()
    config_path = version_dir / "config.json"
    model_path = version_dir / "model.cbm"
    for path in (config_path, model_path):
        if not path.exists():
            raise SystemExit(f"missing required artifact: {path}")

    harness = load_harness()
    config = json.loads(config_path.read_text(encoding="utf-8"))
    cols = [str(name) for name in config["features"]]
    cats = [name for name in cols if name in harness.CAT_COLS]

    # Validation-only loader: raises if any test row is present.
    df = harness.load_experiment_frame(args.data)
    X_all = harness.build_features(df)
    X = X_all[cols]
    y = df["is_fraud"].astype("int8")

    model = CatBoostClassifier()
    model.load_model(str(model_path))

    rows = pick_rows(df)
    Xs = X.iloc[rows]
    pool = Pool(Xs, cat_features=cats)
    pool_probs = np.asarray(model.predict_proba(pool)[:, 1], dtype=float)
    raw_margins = np.asarray(
        model.predict(pool, prediction_type="RawFormulaVal"), dtype=float
    )

    fixture = []
    for pos, row_index in enumerate(rows):
        row = Xs.iloc[pos]
        margin = float(raw_margins[pos])
        probability = 1.0 / (1.0 + math.exp(-margin))
        timestamp = pd.Timestamp(df.iloc[row_index]["event_ts"]).strftime("%Y-%m-%dT%H:%M:%S")
        fixture.append(
            {
                "rowIndex": int(row_index),
                "split": str(df.iloc[row_index]["split"]),
                "eventTime": timestamp + "+01:00",
                "isFraud": int(y.iloc[row_index]),
                "fraudScenario": str(df.iloc[row_index].get("fraud_scenario", "none")),
                "hardCase": str(df.iloc[row_index].get("hard_case", "none")),
                "features": {name: json_value(row[name]) for name in cols},
                "expectedMargin": margin,
                "expectedProbability": probability,
                "catboostPoolProbability": float(pool_probs[pos]),
            }
        )

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(fixture, indent=2, ensure_ascii=False), encoding="utf-8")
    worst = max(abs(r["expectedProbability"] - r["catboostPoolProbability"]) for r in fixture)
    print(
        f"wrote {args.out} rows={len(fixture)} version={version_dir.name} "
        f"features={len(cols)} max |sigmoid(raw)-pool| = {worst:.3e}"
    )
    if worst > 1e-6:
        raise SystemExit(
            "CatBoost raw margin and predict_proba disagree; refusing to write the fixture"
        )


if __name__ == "__main__":
    main()
