"""Feature preparation for the Algerian QR payment fraud dataset (C1).

Only non-label-derived, backward-looking columns are used as features.
See data_collecting/data/docs/DATA_CARD.md for the leakage rules.

The channel-relative amount uses channel means learned on TRAIN rows only.
"""

from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import pandas as pd

PROJECT_DIR = Path(__file__).resolve().parent
# Local copy of the reviewed dataset (used on the remote CPU session), else the
# dataset package in this repo. Override with QR_DATA_DIR (or QR_DATA_PATH /
# QR_HARD_CASES_PATH for individual files).
LOCAL_DATA_DIR = PROJECT_DIR / "data"
DATA_DIR = Path(
    os.environ.get(
        "QR_DATA_DIR",
        LOCAL_DATA_DIR if LOCAL_DATA_DIR.exists() else PROJECT_DIR.parents[1] / "data_collecting" / "data" / "processed",
    )
)
DATA_PATH = Path(os.environ.get("QR_DATA_PATH", DATA_DIR / "qr_payments_algeria.parquet"))
HARD_CASES_PATH = Path(os.environ.get("QR_HARD_CASES_PATH", DATA_DIR / "hard_cases.parquet"))

CAT_FEATURES = [
    "channel",
    "device_os",
    "merchant_sector_naa",
    "merchant_wilaya",
    "payer_home_wilaya",
    "ip_wilaya",
]

NUM_FEATURES = [
    "amount_log",
    "amount_ratio_channel",
    "hour_sin",
    "hour_cos",
    "is_night",
    "device_age_log",
    "device_is_new",
    "ip_mismatch",
    "geo_mismatch",
    "failed_pins_1h",
    "payer_txn_count_1h",
    "payer_amount_log_1h",
    "device_txn_count_1h",
    "merchant_txn_count_1h",
]

FEATURES = CAT_FEATURES + NUM_FEATURES

# Never features: label-derived metadata, identifiers, timestamps, evaluation keys.
EXCLUDED = [
    "txn_id",
    "source",
    "is_simulated",
    "event_ts",
    "merchant_id",
    "merchant_name",
    "merchant_sector_label",
    "payer_id",
    "device_id",
    "scf_revenue_account",
    "fraud_scenario",
    "hard_case",
    "label_source",
    "split",
    "is_fraud",
    # raw columns replaced by engineered versions
    "amount_dzd",
    "device_age_days",
    "hour_of_day",
    "payer_amount_sum_1h",
]


def load_features(path: str | Path = DATA_PATH) -> pd.DataFrame:
    """Load the payment table and add model-ready feature columns."""
    df = pd.read_parquet(path)
    df = df.sort_values("event_ts").reset_index(drop=True)

    df["amount_log"] = np.log1p(df["amount_dzd"])
    hour = df["event_ts"].dt.hour + df["event_ts"].dt.minute / 60.0
    df["hour_sin"] = np.sin(2 * np.pi * hour / 24.0)
    df["hour_cos"] = np.cos(2 * np.pi * hour / 24.0)
    df["device_age_log"] = np.log1p(df["device_age_days"].clip(lower=0))
    df["payer_amount_log_1h"] = np.log1p(df["payer_amount_sum_1h"])

    train = df["split"] == "train"
    channel_mean = df.loc[train].groupby("channel")["amount_dzd"].mean()
    df["amount_ratio_channel"] = df["amount_dzd"] / df["channel"].map(channel_mean)

    for column in CAT_FEATURES:
        df[column] = df[column].astype("category")
    df["is_fraud"] = df["is_fraud"].astype(int)
    return df


def split_frames(df: pd.DataFrame):
    """Return (train, val, test) frames using the dataset's temporal split."""
    return (
        df[df["split"] == "train"],
        df[df["split"] == "val"],
        df[df["split"] == "test"],
    )
