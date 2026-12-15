"""Stage 10: multi-seed confirmation of ratios/grid candidates + honest no-scenario grid check."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RATIOS = [
    "payer_amt_per_txn_1h", "amt_vs_payer_avg_1h",
    "merchant_over_device_1h", "merchant_over_payer_1h",
    "payer_over_device_1h", "velocity_sum_excess", "velocity_nonpayer_max",
    "payer_device_count_diff", "merchant_device_count_diff",
    "device_age_log", "device_age_lt2", "device_age_lt30",
]
GRID = ["collusion_grid_flag", "collusion_grid_resid"]
LR005 = {
    "grow_policy": "Depthwise", "learning_rate": 0.05,
    "iterations": 3000, "od_wait": 250,
}
SEEDS = [42, 7, 13, 21, 2024]
HONEST_EXCLUDE = [
    "device_is_new", "payer_txn_count_1h", "payer_amount_sum_1h",
    "device_txn_count_1h", "merchant_txn_count_1h",
    "payer_amt_ratio", "velocity_max", "night_new_device", "month_idx",
]
RAW_EXTRA = [
    "device_age_log", "device_age_lt2", "device_age_lt30",
    "is_night_amount_z", "is_night_amount_log", "night_failed_pins",
    "failed_pins_ge2", "failed_pins_ge3", "pins_x_amount_log",
    "amount_channel_z_abs",
]
GEO = ["payer_merchant_mismatch", "geo_mismatch_count"]

configs = []
for seed in SEEDS:
    configs.append({
        "name": f"ms_ratios_s{seed}", "group": "ratios_lr005",
        "extra": RATIOS, "params": dict(LR005), "seed": seed,
    })
for seed in SEEDS:
    configs.append({
        "name": f"ms_grid_s{seed}", "group": "grid_ratios_lr005",
        "extra": RATIOS + GRID, "params": dict(LR005), "seed": seed,
    })
configs.append({
    "name": "hon5_geo_grid_dw", "group": "honest_geo_grid_dw",
    "exclude": HONEST_EXCLUDE, "extra": RAW_EXTRA + GEO + GRID,
    "params": {"grow_policy": "Depthwise"}, "seed": 42,
})
configs.append({
    "name": "hon5_geo_grid_lr005", "group": "honest_geo_grid_lr005",
    "exclude": HONEST_EXCLUDE, "extra": RAW_EXTRA + GEO + GRID,
    "params": dict(LR005), "seed": 42,
})
out = ROOT / "configs" / "stage10_confirm.json"
out.write_text(json.dumps(configs, indent=2), encoding="utf-8")
print(f"wrote {out} ({len(configs)} configs)")

temporal = [
    {"name": "t_base", "seed": 42},
    {"name": "t_ratios", "extra": RATIOS,
     "params": {"grow_policy": "Depthwise", "learning_rate": 0.05,
                "iterations": 3000, "od_wait": 250}, "seed": 42},
    {"name": "t_grid", "extra": RATIOS + GRID,
     "params": {"grow_policy": "Depthwise", "learning_rate": 0.05,
                "iterations": 3000, "od_wait": 250}, "seed": 42},
]
tout = ROOT / "configs" / "temporal_finalists.json"
tout.write_text(json.dumps(temporal, indent=2), encoding="utf-8")
print(f"wrote {tout} ({len(temporal)} configs)")
