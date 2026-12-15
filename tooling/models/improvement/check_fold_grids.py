"""Diagnose fold-wise collusion-grid stability (train/val rows only)."""
from __future__ import annotations

import numpy as np
import pandas as pd

from harness import (
    add_amount_grid_features,
    fit_channel_amount_grids,
    load_experiment_frame,
)

df = load_experiment_frame()
y = df["is_fraud"].to_numpy()
ts = pd.to_datetime(df["event_ts"])
month = ts.dt.month.to_numpy()
split = df["split"].to_numpy()

folds = {
    "mar_apr": ((split == "train") & np.isin(month, [1, 2]),
                (split == "train") & np.isin(month, [3, 4])),
    "apr_may": ((split == "train") & np.isin(month, [1, 2, 3]),
                (split == "train") & np.isin(month, [4, 5])),
    "jun_jul": (split == "train", split == "val"),
}

for name, (tr, va) in folds.items():
    grids = fit_channel_amount_grids(df, train_mask=tr)
    X = pd.DataFrame(index=df.index)
    add_amount_grid_features(X, df, grids)
    flag = X["collusion_grid_flag"].to_numpy()
    resid = X["collusion_grid_resid"].to_numpy()
    print(f"\n== {name} train={int(tr.sum())} val={int(va.sum())} ==")
    for ch in sorted(grids):
        m = (df["channel"].astype(str) == ch).to_numpy()
        for label, mask in (("train", tr), ("val", va)):
            mm = m & mask
            n = int(mm.sum())
            nf = int((flag[mm] == 1).sum())
            pos = int(y[mm].sum())
            print(f"{ch:9s} {label:5s} n={n:6d} fraud={pos:4d} flag={nf:5d} "
                  f"g={grids[ch]['g']:.12f} seeds={grids[ch]['n_seed']} hw={grids[ch]['half_width']:.3e}")
        # scenario breakdown for val flag matches
        mv = m & va
        if mv.any():
            sub = df.loc[mv]
            hit = flag[mv] == 1
            tab = sub.loc[hit].groupby(["is_fraud", "fraud_scenario"]).size()
            print("  val flags by label/scenario:", tab.to_dict())
