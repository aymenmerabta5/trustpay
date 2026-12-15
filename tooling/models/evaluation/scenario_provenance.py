"""Provenance of every feature column with respect to the scenario generator.

The dataset is simulated by ``tooling/data_collecting/build_algeria_dataset.py``.
Its ``apply_scenarios`` function mutates *underlying* columns of fraud rows (and
adds companion rows), and later stages derive more columns from those mutated
values.  A "no-scenario" ablation is only clean if every descendant of those
mutations leaves the feature set: removing only the columns literally named
after a scenario leaves the same signal reachable through the raw fields (a
tree can reconstruct ``device_is_new`` from ``device_age_days``, ``is_night``
from ``hour_of_day``, ``ip_mismatch`` from ``ip_wilaya``, ...).  This is the
same failure mode documented by Zhang et al., "Toward Auditable Fraud
Detection" (arXiv:2607.19266), where removing only the derived balance
discrepancy was insufficient because the raw balance fields reconstructed it.

What ``apply_scenarios`` touches
--------------------------------
Direct mutations: ``event_ts`` (night scenarios move the hour; companions are
shifted by 2-55 minutes), ``device_id`` / ``device_os`` / ``device_age_days``
(new attack devices), ``amount_dzd`` (night x2-5, phishing x1-3, collusion
rounded up to 1000, small_burst redrawn, companions copied/scaled),
``channel`` (phishing -> internet), ``ip_wilaya`` (moved off the payer's home
for half of the night-scenario rows), ``failed_pins_1h`` (sim_swap 2-5,
stolen_device sometimes 1-3), plus non-feature bookkeeping
(``burst_id`` / ``burst_size`` / ``fraud_scenario``).

Downstream derivations: ``ip_mismatch`` / ``geo_mismatch`` (from
``ip_wilaya``), ``hour_of_day`` / ``is_night`` (from ``event_ts``), the 1-hour
velocity aggregates (from ``event_ts``, entity ids and ``amount_dzd``),
``device_is_new`` (from ``device_age_days``), and the feature engineering in
``train_catboost.build_features`` / ``walkforward_eval.row_features``.

The policy is conservative on purpose: any column that is a function of a
mutated column is dropped, even when the mutation is partial.  Columns whose
source is never mutated are kept and listed with their justification.
"""
from __future__ import annotations

# column -> why it is a descendant of a scenario mutation
SCENARIO_DESCENDANTS: dict[str, str] = {
    # --- directly mutated underlying columns
    "channel": "phishing rows are forced to channel='internet'",
    "amount_dzd": (
        "amounts are multiplied (night x2-5, phishing x1-3), rounded "
        "(merchant_collusion ceil 1000), redrawn (small_burst) or copied/scaled "
        "to companions"
    ),
    "ip_wilaya": (
        "half of the night-scenario rows move ip_wilaya off the payer's home wilaya"
    ),
    "device_os": "redrawn when a new attack device is created",
    "device_age_days": (
        "attack devices are re-dated to 0-2 days and companion ages grow with "
        "the shifted timestamp"
    ),
    "failed_pins_1h": "sim_swap sets 2-5, stolen_device sometimes 1-3",
    # --- derived from the mutated timestamp
    "hour_of_day": "derived from the mutated event_ts",
    "is_night": "derived from hour_of_day",
    "hour_sin": "function of hour_of_day",
    "hour_cos": "function of hour_of_day",
    "dow": "derived from event_ts (preserved for base rows, not for companions)",
    "day_of_month": "derived from event_ts (preserved for base rows, not for companions)",
    "is_weekend": "derived from dow",
    "month_idx": "derived from event_ts (raw-time proxy)",
    # --- derived from mutated ip / amount / channel
    "ip_mismatch": "ip_wilaya != payer_home_wilaya",
    "geo_mismatch": "ip_wilaya != merchant_wilaya",
    "amount_log": "function of amount_dzd",
    "is_round_100": "function of amount_dzd",
    "is_round_1000": "function of amount_dzd",
    "small_amount": "function of amount_dzd",
    "amount_channel_z": "per-channel z-score of amount_log",
    # --- scenario columns and their pure functions
    "device_is_new": "device_age_days < 7 after the device mutation",
    "payer_txn_count_1h": "1h velocity over the mutated stream",
    "payer_amount_sum_1h": "1h velocity over the mutated stream",
    "device_txn_count_1h": "1h velocity over the mutated stream",
    "merchant_txn_count_1h": "1h velocity over the mutated stream",
    "payer_amt_ratio": "payer_amount_sum_1h / (amount_dzd + 1)",
    "velocity_max": "max of the 1h velocity columns",
    "night_new_device": "is_night * device_is_new",
    "pins_gt0": "failed_pins_1h > 0",
    # --- entity statistics that inherit a mutated identifier
    "device_id_freq": (
        "device_id is re-assigned for new attack devices, so a train-window "
        "frequency is a device-newness proxy"
    ),
}

# column -> why it is legitimate (its source column is never mutated)
RETAINED_FEATURES: dict[str, str] = {
    "merchant_sector_naa": "merchant identity is copied whole from the merchant table",
    "merchant_wilaya": "merchant identity is copied whole from the merchant table",
    "scf_revenue_account": "merchant identity is copied whole from the merchant table",
    "payer_home_wilaya": "payer home wilaya is sampled once and never mutated",
    "payer_id_freq": "payer_id is never mutated",
    "merchant_id_freq": "merchant_id is never mutated",
}

# Stable, grouped order for reports.
NO_SCENARIO_DROP: list[str] = [
    "channel",
    "amount_dzd",
    "ip_wilaya",
    "device_os",
    "device_age_days",
    "failed_pins_1h",
    "hour_of_day",
    "is_night",
    "hour_sin",
    "hour_cos",
    "dow",
    "day_of_month",
    "is_weekend",
    "month_idx",
    "ip_mismatch",
    "geo_mismatch",
    "amount_log",
    "is_round_100",
    "is_round_1000",
    "small_amount",
    "amount_channel_z",
    "device_is_new",
    "payer_txn_count_1h",
    "payer_amount_sum_1h",
    "device_txn_count_1h",
    "merchant_txn_count_1h",
    "payer_amt_ratio",
    "velocity_max",
    "night_new_device",
    "pins_gt0",
    "device_id_freq",
]

assert set(NO_SCENARIO_DROP) == set(SCENARIO_DESCENDANTS)
assert not set(NO_SCENARIO_DROP) & set(RETAINED_FEATURES)


def drop_from(columns: list[str]) -> list[str]:
    """The strict drop list restricted to columns actually present."""
    return [c for c in NO_SCENARIO_DROP if c in columns]
