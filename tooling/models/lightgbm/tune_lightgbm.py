"""Optuna search over LightGBM hyperparameters for the QR-payment fraud detector.

Objective: validation PR-AUC (average precision) on the Jun-Jul split.
The test split is never touched here.

Example:
    python tune_lightgbm.py --trials 100 --timeout 1800
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import lightgbm as lgb
import optuna

from features import CAT_FEATURES, FEATURES, PROJECT_DIR, load_features, split_frames

ARTIFACTS = PROJECT_DIR / "artifacts"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--trials", type=int, default=100)
    parser.add_argument("--timeout", type=int, default=0, help="Seconds; 0 = no timeout")
    parser.add_argument("--tag", default="search")
    parser.add_argument("--warm-start", default=None, help="JSON file with a 'params' dict to enqueue first")
    args = parser.parse_args()

    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    optuna.logging.set_verbosity(optuna.logging.WARNING)

    df = load_features()
    train, val, _ = split_frames(df)
    X_train, y_train = train[FEATURES], train["is_fraud"].to_numpy()
    X_val, y_val = val[FEATURES], val["is_fraud"].to_numpy()
    dtrain = lgb.Dataset(X_train, y_train, categorical_feature=CAT_FEATURES, free_raw_data=False)
    dval = lgb.Dataset(X_val, y_val, reference=dtrain, free_raw_data=False)

    def objective(trial: optuna.Trial) -> float:
        params = {
            "objective": "binary",
            "metric": "average_precision",
            "verbosity": -1,
            "n_jobs": -1,
            "bagging_freq": 1,
            "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.1, log=True),
            "num_leaves": trial.suggest_int("num_leaves", 15, 255),
            "max_depth": trial.suggest_int("max_depth", 3, 12),
            "min_child_samples": trial.suggest_int("min_child_samples", 20, 500, log=True),
            "feature_fraction": trial.suggest_float("feature_fraction", 0.5, 1.0),
            "bagging_fraction": trial.suggest_float("bagging_fraction", 0.5, 1.0),
            "lambda_l1": trial.suggest_float("lambda_l1", 1e-3, 10.0, log=True),
            "lambda_l2": trial.suggest_float("lambda_l2", 1e-3, 50.0, log=True),
            "scale_pos_weight": trial.suggest_float("scale_pos_weight", 1.0, 200.0, log=True),
            "seed": 42,
        }
        model = lgb.train(
            params,
            dtrain,
            num_boost_round=3000,
            valid_sets=[dval],
            valid_names=["val"],
            callbacks=[lgb.early_stopping(150, verbose=False), lgb.log_evaluation(0)],
        )
        trial.set_user_attr("best_iteration", int(model.best_iteration or 3000))
        return float(model.best_score["val"]["average_precision"])

    study = optuna.create_study(
        direction="maximize",
        sampler=optuna.samplers.TPESampler(seed=42),
        study_name=args.tag,
    )
    if args.warm_start:
        warm = json.loads(Path(args.warm_start).read_text(encoding="utf-8"))
        warm_params = warm.get("params", warm)
        valid = {
            key: value
            for key, value in warm_params.items()
            if key
            in {
                "learning_rate",
                "num_leaves",
                "max_depth",
                "min_child_samples",
                "feature_fraction",
                "bagging_fraction",
                "lambda_l1",
                "lambda_l2",
                "scale_pos_weight",
            }
        }
        if valid:
            study.enqueue_trial(valid)
    study.optimize(objective, n_trials=args.trials, timeout=args.timeout or None)

    trials = study.trials_dataframe()
    trials.to_csv(ARTIFACTS / f"trials_{args.tag}.csv", index=False)
    best = {
        "params": study.best_params,
        "best_iteration": study.best_trial.user_attrs.get("best_iteration"),
        "val_ap": study.best_value,
        "n_trials": len(study.trials),
    }
    (ARTIFACTS / "best_params.json").write_text(json.dumps(best, indent=2), encoding="utf-8")
    print(json.dumps(best, indent=2), flush=True)


if __name__ == "__main__":
    main()
