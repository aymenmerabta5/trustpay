"""Stage 9: calibrated collusion-grid feature on top of the 46f ratio candidate."""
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


def make(name: str, extra: list[str], params: dict, exclude: list[str] | None = None) -> dict:
    out = {"name": name, "extra": extra, "params": params, "seed": 42}
    if exclude:
        out["exclude"] = exclude
    return out


CONFIGS = [
    make("g_ratios_lr005", RATIOS + GRID, dict(LR005)),
    make("g_ratios_flag_only", RATIOS + ["collusion_grid_flag"], dict(LR005)),
    make("g_ratios_resid_only", RATIOS + ["collusion_grid_resid"], dict(LR005)),
    make("g_ratios_default", RATIOS + GRID, {"grow_policy": "Depthwise"}),
    make("g_ratios_d7", RATIOS + GRID, dict(LR005, depth=7)),
    make("g_ratios_lg", RATIOS + GRID, {"grow_policy": "Lossguide", "max_leaves": 64}),
    make("g_ratios_nomonth_lr005", RATIOS + GRID, dict(LR005), exclude=["month_idx"]),
    make("g_base_lr005", GRID, dict(LR005)),
]

out = ROOT / "configs" / "stage9_grid.json"
out.write_text(json.dumps(CONFIGS, indent=2), encoding="utf-8")
print(f"wrote {out} ({len(CONFIGS)} configs)")
