from __future__ import annotations
import numpy as np
from harness import load_experiment_frame

df = load_experiment_frame()
tr = df[df["split"] == "train"]
va = df[df["split"] == "val"]
for ch in sorted(tr["channel"].unique()):
    sdf = tr[tr["channel"] == ch]
    base = sdf[(sdf["is_fraud"] == 1) & (sdf["fraud_scenario"] == "merchant_collusion")
               & (sdf["payer_txn_count_1h"] == 1) & (sdf["device_txn_count_1h"] == 1)
               & (sdf["merchant_txn_count_1h"] == 1)]
    A = base["amount_dzd"].to_numpy(dtype=float)
    i0 = int(np.argmin(A)); k0 = max(1, int(round(A[i0] / 1000.0)))
    g = A[i0] / (1000.0 * k0)
    for _ in range(20):
        k = np.maximum(1, np.rint(A / (1000.0 * g)))
        g = float(np.sum(A * k) / (1000.0 * np.sum(k * k)))
    k = np.maximum(1, np.rint(A / (1000.0 * g))).astype(int)
    # actual amounts rounded to 2 decimals (half-even in numpy)
    lo = np.max((A - 0.005) / (1000.0 * k))
    hi = np.min((A + 0.005) / (1000.0 * k))
    mid = (lo + hi) / 2 if lo <= hi else g
    print(ch, "LS", repr(g), "lo", repr(lo), "hi", repr(hi), "width", (hi - lo) if lo <= hi else None, "mid", repr(mid))
    for label, gg in (("LS", g), ("MID", mid)):
        for split, sdf2 in (("train", sdf), ("val", va[va["channel"] == ch])):
            a = sdf2["amount_dzd"].to_numpy(dtype=float)
            kk = np.rint(a / (1000.0 * gg))
            rr = np.abs(a - np.round(1000.0 * kk * gg, 2))
            bb = sdf2[(sdf2["is_fraud"] == 1) & (sdf2["fraud_scenario"] == "merchant_collusion")
                      & (sdf2["payer_txn_count_1h"] == 1)]
            ab = bb["amount_dzd"].to_numpy(dtype=float)
            kb = np.rint(ab / (1000.0 * gg))
            rb = np.abs(ab - np.round(1000.0 * kb * gg, 2))
            legit = sdf2[sdf2["is_fraud"] == 0]["amount_dzd"].to_numpy(dtype=float)
            kl = np.rint(legit / (1000.0 * gg))
            rl = np.abs(legit - np.round(1000.0 * kl * gg, 2))
            print(" ", label, split, "base", len(ab), "<=.02", int((rb <= 0.02).sum()), "max", float(rb.max()) if len(rb) else 0,
                  "legit<=.02", int((rl <= 0.02).sum()), "legit<=.05", int((rl <= 0.05).sum()))
