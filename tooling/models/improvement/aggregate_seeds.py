"""Aggregate validation-only result JSONs into multi-seed group summaries.

Each config in a multi-seed sweep sets spec.group to the candidate name; this
script reports mean/std across seeds for the validation metrics that matter.
"""
from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
RESULTS = ROOT / "runs" / "results"

METRICS = {
    "ap": lambda v: v["pr_auc"],
    "roc": lambda v: v["roc_auc"],
    "f1": lambda v: v["at_best_f1"]["f1"],
    "prec_f1": lambda v: v["at_best_f1"]["precision"],
    "rec_f1": lambda v: v["at_best_f1"]["recall"],
    "ev_f1": lambda v: v["at_best_f1"].get("event_recall") or 0.0,
    "rec_f2": lambda v: v["at_best_f2"]["recall"],
    "prec_95": lambda v: v["at_precision_95"]["precision"],
    "rec_95": lambda v: v["at_precision_95"]["recall"],
    "cap_p": lambda v: v["at_capacity_0p5"]["precision"],
    "cap_r": lambda v: v["at_capacity_0p5"]["recall"],
    "r@fpr0.5": lambda v: v.get("recall_at_fpr_0_005", 0.0),
    "logloss": lambda v: v["log_loss"],
    "brier": lambda v: v["brier"],
    "iter": lambda v: 0.0,
}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--prefix", default="ms_")
    ap.add_argument("--per-seed", action="store_true")
    args = ap.parse_args()

    groups: dict[str, list[dict]] = defaultdict(list)
    for p in sorted(RESULTS.glob("*.json")):
        rec = json.loads(p.read_text(encoding="utf-8"))
        name = rec.get("name", p.stem)
        if args.prefix and not name.startswith(args.prefix):
            continue
        group = rec.get("spec", {}).get("group", name)
        groups[group].append(rec)

    rows = []
    for group, recs in groups.items():
        recs.sort(key=lambda r: int(r.get("seed", 0)))
        seeds = [int(r.get("seed", 0)) for r in recs]
        row = {"group": group, "n": len(recs), "seeds": seeds, "features": recs[0].get("n_features")}
        for key, fn in METRICS.items():
            if key == "iter":
                vals = [float(r.get("fit", {}).get("best_iteration", 0)) for r in recs]
            else:
                vals = [float(fn(r["val"])) for r in recs]
            arr = np.asarray(vals)
            row[key] = float(arr.mean())
            row[key + "_std"] = float(arr.std(ddof=1)) if arr.size > 1 else 0.0
        rows.append(row)
        if args.per_seed:
            for r in recs:
                v = r["val"]
                print(
                    f"  {r['name']:28s} seed={int(r.get('seed', 0)):5d} "
                    f"AP={v['pr_auc']:.5f} ROC={v['roc_auc']:.5f} "
                    f"F1={v['at_best_f1']['f1']:.5f} "
                    f"evF1={v['at_best_f1'].get('event_recall') or 0.0:.4f} "
                    f"capR={v['at_capacity_0p5']['recall']:.4f} "
                    f"iter={r.get('fit', {}).get('best_iteration')}"
                )

    rows.sort(key=lambda r: r["ap"], reverse=True)
    if not rows:
        print("no matching results")
        return
    print(
        f"{'group':26s} {'n':>2s} {'nf':>3s} {'AP':>8s} {'±':>6s} {'ROC':>8s} {'±':>6s} "
        f"{'F1':>8s} {'±':>6s} {'evF1':>7s} {'R@F2':>7s} {'R95':>7s} "
        f"{'capR':>7s} {'logL':>8s} {'brier':>9s} {'it':>6s}"
    )
    for r in rows:
        print(
            f"{r['group']:26s} {r['n']:2d} {str(r['features']):>3s} "
            f"{r['ap']:.5f} {r['ap_std']:.4f} {r['roc']:.5f} {r['roc_std']:.4f} "
            f"{r['f1']:.5f} {r['f1_std']:.4f} {r['ev_f1']:.4f} {r['rec_f2']:.4f} "
            f"{r['rec_95']:.4f} {r['cap_r']:.4f} {r['logloss']:.5f} {r['brier']:.6f} "
            f"{r['iter']:.0f}"
        )


if __name__ == "__main__":
    main()
