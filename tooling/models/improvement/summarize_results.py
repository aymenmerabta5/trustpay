"""Print compact metrics for experiment result JSONs."""
from __future__ import annotations

import argparse
import glob
import json
from pathlib import Path


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("patterns", nargs="+", help="glob patterns under runs/results")
    args = ap.parse_args()
    paths = []
    for pat in args.patterns:
        paths.extend(glob.glob(pat))
    for p in sorted(set(paths)):
        d = json.loads(Path(p).read_text(encoding="utf-8"))
        v = d.get("val", {})
        f1 = v.get("at_best_f1", {})
        f2 = v.get("at_best_f2", {})
        cap = v.get("at_capacity_0p5", {})
        p95 = v.get("at_precision_95", {})
        print(
            f"{Path(p).name:36s} nf={d.get('n_features','?'):>3} "
            f"AP={v.get('pr_auc', 0):.5f} ROC={v.get('roc_auc', 0):.5f} "
            f"F1={f1.get('f1', 0):.5f} evR={f1.get('event_recall', 0):.4f} "
            f"F2R={f2.get('recall', 0):.4f} P95={p95.get('precision', 0):.4f} "
            f"capP={cap.get('precision', 0):.4f} capR={cap.get('recall', 0):.4f} "
            f"brier={v.get('brier', 0):.7f} logloss={v.get('log_loss', 0):.7f} "
            f"iter={d.get('fit', {}).get('best_iteration','?')} "
            f"fit={d.get('fit', {}).get('fit_seconds', 0):.1f}s"
        )


if __name__ == "__main__":
    main()
