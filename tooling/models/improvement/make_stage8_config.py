"""Generate hyperparameter refinement configs for the 46-feature ratio candidate."""
from __future__ import annotations

import json
from pathlib import Path

RATIOS = [
    "payer_amt_per_txn_1h", "amt_vs_payer_avg_1h",
    "merchant_over_device_1h", "merchant_over_payer_1h",
    "payer_over_device_1h", "velocity_sum_excess", "velocity_nonpayer_max",
    "payer_device_count_diff", "merchant_device_count_diff",
    "device_age_log", "device_age_lt2", "device_age_lt30",
]

BASE_LR005 = {
    "grow_policy": "Depthwise",
    "learning_rate": 0.05,
    "iterations": 3000,
    "od_wait": 250,
}


def cfg(name: str, params: dict, *, exclude: list[str] | None = None) -> dict:
    p = dict(BASE_LR005)
    p.update(params)
    out = {"name": name, "extra": RATIOS, "params": p, "seed": 42}
    if exclude:
        out["exclude"] = exclude
    return out


CONFIGS = [
    cfg("hp2_lr003", {"learning_rate": 0.03, "iterations": 4000, "od_wait": 300}),
    cfg("hp2_d7", {"depth": 7}),
    cfg("hp2_d5", {"depth": 5}),
    cfg("hp2_l2_2", {"l2_leaf_reg": 2}),
    cfg("hp2_l2_4", {"l2_leaf_reg": 4}),
    cfg("hp2_l2_8", {"l2_leaf_reg": 8}),
    cfg("hp2_rsm08", {"rsm": 0.8}),
    cfg("hp2_rs05", {"random_strength": 0.5}),
    cfg("hp2_rs2", {"random_strength": 2.0}),
    cfg("hp2_bag0", {"bagging_temperature": 0.0}),
    cfg("hp2_bern08", {"bootstrap_type": "Bernoulli", "subsample": 0.8}),
    cfg("hp2_lossguide_lr005_64", {
        "grow_policy": "Lossguide", "max_leaves": 64, "learning_rate": 0.05,
        "iterations": 3000, "od_wait": 250,
    }),
    cfg("hp2_lossguide_lr005_32", {
        "grow_policy": "Lossguide", "max_leaves": 32, "learning_rate": 0.05,
        "iterations": 3000, "od_wait": 250,
    }),
    cfg("hp2_prauc", {"eval_metric": "PRAUC"}),
    cfg("hp2_has_time", {"has_time": True}),
    cfg("hp2_nomonth_lr005", {}, exclude=["month_idx"]),
]


def main() -> None:
    out = Path(__file__).resolve().parent / "configs" / "stage8_hp.json"
    out.write_text(json.dumps(CONFIGS, indent=2), encoding="utf-8")
    print(f"wrote {out} ({len(CONFIGS)} configs)")


if __name__ == "__main__":
    main()
