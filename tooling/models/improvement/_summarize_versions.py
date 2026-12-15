import json
from pathlib import Path
p=Path("tooling/models/improvement/versions")
for vid in ["v2_ratios","v3_grid","v3_partial_noscenario","v3_strict_noscenario"]:
    r=json.loads((p/vid/"report.json").read_text())
    x=r["primary"]["train_only"]
    print("===",vid,"===")
    print("keys", list(r.keys()))
    print("primary keys", list(r["primary"].keys()))
    print("train_only keys", list(x.keys()))
    print("val", {k:x["val"].get(k) for k in ["pr_auc","roc_auc","brier","log_loss","ece"]})
    print("test", {k:x["test"].get(k) for k in ["pr_auc","roc_auc","brier","log_loss","ece"]})
    print("policies", x.get("policies"))
    print("best_iteration", x.get("best_iteration"))
    print("calibration", x.get("calibration"))
    print("refit", {k:r["primary"].get("refit",{}).get("test",{}).get(k) for k in ["pr_auc","roc_auc","brier","log_loss"]})
    print("agg train", r["aggregate"]["train_only"].get("validation_pr_auc"), r["aggregate"]["train_only"].get("test_pr_auc"))
    print("agg refit", r["aggregate"].get("refit",{}).get("test_pr_auc"))
    print("bootstrap test", x.get("bootstrap_test"))
    print("groups", x.get("test",{}).get("by_channel"))
