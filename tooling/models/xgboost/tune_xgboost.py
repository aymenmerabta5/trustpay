"""Optuna search over XGBoost hyperparameters for the QR-payment fraud detector.

Objective: validation PR-AUC (average precision) on the Jun-Jul split.
The test split is never touched here.

Example:
    python tune_xgboost.py --trials 100 --timeout 1800
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import optuna
import xgboost as xgb

from features import FEATURES, PROJECT_DIR, load_features, split_frames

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
    dtrain = xgb.DMatrix(train[FEATURES], label=train["is_fraud"].to_numpy(), enable_categorical=True)
    dval = xgb.DMatrix(val[FEATURES], label=val["is_fraud"].to_numpy(), enable_categorical=True)

    def objective(trial: optuna.Trial) -> float:
        params = {
            "objective": "binary:logistic",
            "eval_metric": "aucpr",
            "tree_method": "hist",
            "nthread": -1,
            "seed": 42,
            "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.1, log=True),
            "max_depth": trial.suggest_int("max_depth", 3, 10),
            "min_child_weight": trial.suggest_float("min_child_weight", 1.0, 50.0, log=True),
            "subsample": trial.suggest_float("subsample", 0.5, 1.0),
            "colsample_bytree": trial.suggest_float("colsample_bytree", 0.5, 1.0),
            "reg_alpha": trial.suggest_float("reg_alpha", 1e-3, 10.0, log=True),
            "reg_lambda": trial.suggest_float("reg_lambda", 1e-3, 50.0, log=True),
            "gamma": trial.suggest_float("gamma", 1e-3, 5.0, log=True),
            "scale_pos_weight": trial.suggest_float("scale_pos_weight", 1.0, 200.0, log=True),
        }
        model = xgb.train(
            params,
            dtrain,
            num_boost_round=3000,
            evals=[(dval, "val")],
            early_stopping_rounds=150,
            verbose_eval=False,
        )
        trial.set_user_attr("best_iteration", int(model.best_iteration or 3000))
        return float(model.best_score)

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
                "max_depth",
                "min_child_weight",
                "subsample",
                "colsample_bytree",
                "reg_alpha",
                "reg_lambda",
                "gamma",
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
