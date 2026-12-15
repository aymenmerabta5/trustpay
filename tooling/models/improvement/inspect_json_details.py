"""Inspect a CatBoost JSON model export structure for serving support."""
from __future__ import annotations

import json
import os
from pathlib import Path

path = Path("versions/v2_ratios/model.json")
d = json.loads(path.read_text())
fi = d["features_info"]
print("sizes", [(p, os.path.getsize(p)) for p in ["versions/v2_ratios/model.json", "versions/v2_ratios/model.cbm"]])
print("top keys", d.keys())
print("fi keys", fi.keys())
print("floats0", fi["float_features"][0])
print("cats first2", json.dumps(fi["categorical_features"][:2])[:600])
print("ctrs0", fi["ctrs"][0])
ident0 = fi["ctrs"][0]["identifier"]
t = d["ctr_data"][ident0]
print("ctr table keys", t.keys(), "stride", t["hash_stride"], "first 15", t["hash_map"][:15])
print("tree0 keys", d["trees"][0].keys())
print("tree0 sample", json.dumps(d["trees"][0])[:700])
print("model_info keys", list(d.get("model_info", {}).keys())[:40])
print("scale", d["scale_and_bias"])
print("num ctrs", len(fi["ctrs"]), "num ctr_data", len(d["ctr_data"]))
print("ctr defs sample multi", [c for c in fi["ctrs"] if len(c["elements"]) > 1][:2])
print("ctr types", sorted(set(c.get("ctr_type") for c in fi["ctrs"])))
print("element types", sorted(set(el.get("combination_element") for c in fi["ctrs"] for el in c["elements"])))
print("cat feature keys per cat", [list(c.keys()) for c in fi["categorical_features"]])
print("float feature keys", [list(c.keys()) for c in fi["float_features"][:1]])
# collect onehot and unique split samples per type
seen = set()
out = []
leaf_samples = []
node_keys = set()
split_keys = set()
types = {}

def walk(n):
    node_keys.update(n.keys())
    if "split" not in n:
        if len(leaf_samples) < 3:
            leaf_samples.append(n)
        return
    s = n["split"]
    split_keys.update(s.keys())
    types.setdefault(s["split_type"], s)
    if s["split_type"] == "OneHotFeature":
        k = (s.get("cat_feature_index"), s.get("value"), s.get("split_index"))
        if k not in seen:
            seen.add(k)
            out.append(s)
    walk(n["left"])
    walk(n["right"])

for t in d["trees"]:
    walk(t)
print("node keys", node_keys)
print("split keys", split_keys)
print("split type samples", types)
print("onehot splits", out)
print("leaf samples", leaf_samples[:2])
# examine one hot hash value vs cat feature in training data
import pandas as pd
fi_cat = fi["categorical_features"]
print("cat names", [(c["feature_id"], c["feature_index"], c["flat_feature_index"]) for c in fi_cat])
print("float names", [(f["feature_id"], f["feature_index"], f["flat_feature_index"]) for f in fi["float_features"][:3]])
