"""Summarize validation-only experiment result JSON files."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RESULTS = ROOT / "runs" / "results"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sort", default="pr_auc")
    ap.add_argument("--filter", default="")
    ap.add_argument("--glob", default="*.json")
    args = ap.parse_args()
    rows = []
    for p in sorted(RESULTS.glob(args.glob)):
        rec = json.loads(p.read_text(encoding="utf-8"))
        name = rec["name"]
        if args.filter and args.filter not in name:
            continue
        v = rec["val"]
        rows.append({
            "name": name,
            "nfeat": rec.get("n_features"),
            "pr_auc": v.get("pr_auc", 0.0),
            "roc_auc": v.get("roc_auc", 0.0),
            "f1": v.get("at_best_f1", {}).get("f1", 0.0),
            "prec_f1": v.get("at_best_f1", {}).get("precision", 0.0),
            "rec_f1": v.get("at_best_f1", {}).get("recall", 0.0),
            "ev_f1": v.get("at_best_f1", {}).get("event_recall") or 0.0,
            "rec_f2": v.get("at_best_f2", {}).get("recall", 0.0),
            "prec_95": v.get("at_precision_95", {}).get("precision", 0.0),
            "rec_95": v.get("at_precision_95", {}).get("recall", 0.0),
            "ev_95": v.get("at_precision_95", {}).get("event_recall") or 0.0,
            "cap_p": v.get("at_capacity_0p5", {}).get("precision", 0.0),
            "cap_r": v.get("at_capacity_0p5", {}).get("recall", 0.0),
            "r@fpr0.5%": v.get("recall_at_fpr_0_005", 0.0),
            "logloss": v.get("log_loss", 0.0),
            "brier": v.get("brier", 0.0),
            "iter": rec.get("fit", {}).get("best_iteration"),
            "fit_s": rec.get("fit", {}).get("fit_seconds"),
        })
    rows.sort(key=lambda r: r[args.sort], reverse=True)
    if not rows:
        print("no results")
        return
    print(f"{'name':42s} {'nf':>3s} {'AP':>8s} {'ROC':>8s} {'F1':>8s} {'P@F1':>6s} {'R@F1':>6s} {'evF1':>6s} {'R@F2':>6s} {'P95':>6s} {'R95':>6s} {'capP':>6s} {'capR':>6s} {'R5000':>6s} {'logL':>7s} {'brier':>8s} {'it':>4s} {'s':>6s}")
    for r in rows:
        print(
            f"{r['name']:42s} {str(r['nfeat']):>3s} {r['pr_auc']:.5f} {r['roc_auc']:.5f} "
            f"{r['f1']:.5f} {r['prec_f1']:.4f} {r['rec_f1']:.4f} {r['ev_f1']:.4f} {r['rec_f2']:.4f} "
            f"{r['prec_95']:.4f} {r['rec_95']:.4f} {r['cap_p']:.4f} {r['cap_r']:.4f} {r['r@fpr0.5%']:.4f} "
            f"{r['logloss']:.4f} {r['brier']:.6f} {str(r['iter']):>4s} {str(r['fit_s']):>6s}"
        )


if __name__ == "__main__":
    main()
