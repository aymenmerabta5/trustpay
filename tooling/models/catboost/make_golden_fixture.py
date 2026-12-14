"""Write a golden fixture for the TypeScript CatBoost runtime.

Scores a diverse sample of dataset rows with CatBoost's own Python export
(`apply_catboost_model`) and with `predict_proba`, so the TypeScript port can be
checked to floating-point tolerance against the reference implementation.

Run from this directory: python make_golden_fixture.py
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from catboost import CatBoostClassifier, Pool

from export_serving_bundle import load_export, normalize_hash_key
from train_catboost import CAT_COLS, build_features, load_frame, select

ROOT = Path(__file__).resolve().parent
MODEL = ROOT / "runs" / "best_model.cbm"
OUT = ROOT.parents[2] / "packages" / "services" / "tests" / "fixtures" / "catboost-golden.json"


def pick_rows(df):
    """A deterministic, diverse sample: channels x outcomes x hard cases."""
    rng = np.random.default_rng(42)
    chosen: list[int] = []
    test = df[df["split"] == "test"]

    def add(frame, n):
        if len(frame) == 0:
            return
        for i in rng.choice(frame.index.to_numpy(), size=min(n, len(frame)), replace=False):
            if int(i) not in chosen:
                chosen.append(int(i))

    for channel in sorted(df["channel"].unique()):
        add(test[(test["channel"] == channel) & (test["is_fraud"] == 0)], 1)
        add(test[(test["channel"] == channel) & (test["is_fraud"] == 1)], 1)
    add(test[test["hard_case"] == "legit_small_burst_new_device"], 2)
    add(test[test["hard_case"] == "fraud_small_burst_new_device"], 2)
    for scenario in sorted(df["fraud_scenario"].unique()):
        if scenario == "none":
            continue
        add(test[test["fraud_scenario"] == scenario], 1)
    # edge values: max amount, min amount, oldest/newest device
    add(test.nlargest(1, "amount_dzd"), 1)
    add(test.nsmallest(1, "amount_dzd"), 1)
    add(test.nlargest(1, "device_age_days"), 1)
    add(test.nsmallest(1, "device_age_days"), 1)
    return sorted(chosen)


def main() -> None:
    exp = load_export()
    # The generated exporter escapes non-ASCII cat values; restore the real strings.
    exp.cat_features_hashes = {
        normalize_hash_key(key): value for key, value in exp.cat_features_hashes.items()
    }
    df = load_frame()
    X_all, groups = build_features(df)
    X, cats = select(X_all, groups, {"core", "engineered", "scenario"})
    y = df["is_fraud"].astype("int8")
    model = CatBoostClassifier()
    model.load_model(str(MODEL))

    rows = pick_rows(df)
    Xs = X.iloc[rows]
    pool_probs = model.predict_proba(Pool(Xs, cat_features=cats))[:, 1]

    fixture = []
    for pos, row_index in enumerate(rows):
        row = Xs.iloc[pos]
        float_features = [float(row[name]) for name in X.columns if name not in CAT_COLS]
        cat_features = [str(row[name]) for name in X.columns if name in CAT_COLS]
        margin = float(exp.apply_catboost_model(float_features, cat_features))
        probability = 1 / (1 + np.exp(-margin))
        fixture.append(
            {
                "rowIndex": int(row_index),
                "split": str(df.iloc[row_index]["split"]),
                "eventTime": df.iloc[row_index]["event_ts"].strftime("%Y-%m-%dT%H:%M:%S")
                + "+01:00",
                "isFraud": int(y.iloc[row_index]),
                "fraudScenario": str(df.iloc[row_index]["fraud_scenario"]),
                "hardCase": str(df.iloc[row_index]["hard_case"]),
                "features": {name: row[name].item() if hasattr(row[name], "item") else row[name] for name in X.columns},
                "expectedMargin": margin,
                "expectedProbability": probability,
                "catboostPoolProbability": float(pool_probs[pos]),
            }
        )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(fixture, indent=2, ensure_ascii=False), encoding="utf-8")
    worst = max(abs(r["expectedProbability"] - r["catboostPoolProbability"]) for r in fixture)
    print(f"wrote {OUT} rows={len(fixture)} max |export-pool| = {worst:.3e}")
    if worst > 1e-6:
        raise SystemExit(
            "The generated Python export disagrees with CatBoost itself; regenerate "
            "runs/best_model_export.py from runs/best_model.cbm before serving."
        )


if __name__ == "__main__":
    main()
