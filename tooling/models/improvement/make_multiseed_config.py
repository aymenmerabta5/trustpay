"""Generate the multi-seed validation config for top stage-2/3 candidates."""
from __future__ import annotations

import json
from pathlib import Path

SEEDS = [42, 7, 13, 21, 2024]
RATIOS = [
    "payer_amt_per_txn_1h", "amt_vs_payer_avg_1h",
    "merchant_over_device_1h", "merchant_over_payer_1h",
    "payer_over_device_1h", "velocity_sum_excess", "velocity_nonpayer_max",
    "payer_device_count_diff", "merchant_device_count_diff",
    "device_age_log", "device_age_lt2", "device_age_lt30",
]

CANDIDATES = [
    {
        "group": "base_sym",
        "params": {},
    },
    {
        "group": "base_dw",
        "params": {"grow_policy": "Depthwise"},
    },
    {
        "group": "ratios_dw",
        "extra": RATIOS,
        "params": {"grow_policy": "Depthwise"},
    },
    {
        "group": "ratios_dw_lr005",
        "extra": RATIOS,
        "params": {
            "grow_policy": "Depthwise",
            "learning_rate": 0.05,
            "iterations": 3000,
            "od_wait": 250,
        },
    },
    {
        "group": "ratios_lg",
        "extra": RATIOS,
        "params": {"grow_policy": "Lossguide", "max_leaves": 64},
    },
]


def main() -> None:
    configs = []
    for cand in CANDIDATES:
        for seed in SEEDS:
            spec = dict(cand)
            spec["name"] = f"ms_{cand['group']}_s{seed}"
            spec["seed"] = seed
            configs.append(spec)
    out = Path(__file__).resolve().parent / "configs" / "stage5_multiseed.json"
    out.write_text(json.dumps(configs, indent=2), encoding="utf-8")
    print(f"wrote {out} ({len(configs)} configs)")


if __name__ == "__main__":
    main()
