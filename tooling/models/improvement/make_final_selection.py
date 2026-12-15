"""Build the frozen final holdout selection (pre-registered before one test run)."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SEEDS = [42, 7, 13, 21, 2024]
RATIOS = [
    "payer_amt_per_txn_1h", "amt_vs_payer_avg_1h",
    "merchant_over_device_1h", "merchant_over_payer_1h",
    "payer_over_device_1h", "velocity_sum_excess", "velocity_nonpayer_max",
    "payer_device_count_diff", "merchant_device_count_diff",
    "device_age_log", "device_age_lt2", "device_age_lt30",
]
GRID = ["collusion_grid_flag", "collusion_grid_resid"]
LR005 = {
    "grow_policy": "Depthwise",
    "learning_rate": 0.05,
    "iterations": 3000,
    "od_wait": 250,
}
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
STRICT_RETAINED = [
    "merchant_sector_naa", "merchant_wilaya", "scf_revenue_account",
    "payer_home_wilaya", "payer_id_freq", "merchant_id_freq",
]

SELECTION = {
    "protocol": (
        "All versions were frozen before this single test evaluation. Selection used "
        "only train/validation rows: 5-seed validation means plus expanding-month "
        "temporal folds inside Jan-Jul. Test labels/rows were never used for feature "
        "selection, tuning, thresholds, or version choice."
    ),
    "primary_version": "v3_grid",
    "versions": [
        {
            "version_id": "v2_ratios",
            "label": "Velocity/device ratio expansion (46 features)",
            "notes": (
                "Adds 12 train-derived velocity-shape, amount-ratio and device-age "
                "features on top of the 34 baseline features. Multi-seed validation "
                "PR-AUC 0.94114 +/- 0.0010 vs baseline 0.93645 +/- 0.0008."
            ),
            "selection_source": (
                "configs/stage10_confirm.json group ratios_lr005; temporal mean AP 0.93391"
            ),
            "feature_spec": {"extra": RATIOS},
            "params": dict(LR005),
            "seeds": SEEDS,
            "primary_seed": 42,
            "refit": True,
        },
        {
            "version_id": "v3_grid",
            "label": "Ratio expansion + train-fitted collusion amount lattice (48 features)",
            "notes": (
                "Adds the 12 ratio features plus two features measuring alignment of "
                "(channel, amount) to the per-channel 1000-DZD lattice fitted from "
                "train-split merchant-collusion seed rows only. Multi-seed validation "
                "PR-AUC 0.96594 +/- 0.0005; temporal mean AP 0.96161 (best of finalists). "
                "Pre-registered primary version."
            ),
            "selection_source": (
                "configs/stage10_confirm.json group grid_ratios_lr005; "
                "configs/temporal_finalists.json t_grid"
            ),
            "feature_spec": {"extra": RATIOS + GRID},
            "params": dict(LR005),
            "seeds": SEEDS,
            "primary_seed": 42,
            "refit": True,
        },
        {
            "version_id": "v3_partial_noscenario",
            "label": "Partial operational ablation (37 features, no named scenario columns)",
            "notes": (
                "Drops the five named scenario columns, their pure derived features and "
                "month_idx but keeps raw fields that scenario mutations also touch "
                "(amount, channel, IP, device age, failed PINs, hour). Validation PR-AUC "
                "is ~0.616; this is an optimistic partial ablation, NOT the true "
                "no-scenario lower bound."
            ),
            "selection_source": "configs/stage4_honest.json hon4_plus_geo_dw",
            "feature_spec": {
                "exclude": HONEST_EXCLUDE,
                "extra": RAW_EXTRA + GEO,
            },
            "params": {"grow_policy": "Depthwise"},
            "seeds": SEEDS,
            "primary_seed": 42,
            "refit": True,
        },
        {
            "version_id": "v3_strict_noscenario",
            "label": "Strict scenario-provenance ablation (6 retained features)",
            "notes": (
                "Retains only columns whose source is never mutated by the scenario "
                "generator: merchant identity fields, payer home wilaya, and payer/"
                "merchant train-window frequencies. This is the true no-scenario lower "
                "bound and is expected to be near chance on this simulated dataset."
            ),
            "selection_source": "tooling/models/evaluation/scenario_provenance.py retained set",
            "feature_spec": {"include": STRICT_RETAINED},
            "params": {},
            "seeds": SEEDS,
            "primary_seed": 42,
            "refit": True,
        },
    ],
}

out = ROOT / "configs" / "final_selection.json"
out.write_text(json.dumps(SELECTION, indent=2), encoding="utf-8")
print(f"wrote {out} ({len(SELECTION['versions'])} versions)")
