"""Build the temporal-fold config for the finalist candidates."""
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

CONFIGS = [
    {"name": "t_base", "seed": 42},
    {"name": "t_ratios", "extra": RATIOS, "params": dict(LR005), "seed": 42},
    {"name": "t_grid", "extra": RATIOS + GRID, "params": dict(LR005), "seed": 42},
    {"name": "t_grid_nomonth", "extra": RATIOS + GRID, "params": dict(LR005),
     "exclude": ["month_idx"], "seed": 42},
    {"name": "t_grid_default", "extra": RATIOS + GRID,
     "params": {"grow_policy": "Depthwise"}, "seed": 42},
    {"name": "t_grid_d7", "extra": RATIOS + GRID,
     "params": dict(LR005, depth=7), "seed": 42},
]

out = ROOT / "configs" / "temporal_finalists.json"
out.write_text(json.dumps(CONFIGS, indent=2), encoding="utf-8")
print(f"wrote {out} ({len(CONFIGS)} configs)")
