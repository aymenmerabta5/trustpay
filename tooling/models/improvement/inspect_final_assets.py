import json
from pathlib import Path

for vid in ("v3_grid",):
    p = Path(f"versions/{vid}/model.json")
    if not p.exists():
        print("missing", p)
        continue
    d = json.loads(p.read_text())
    fi = d["features_info"]
    print("top keys", sorted(d.keys()))
    print("fi keys", sorted(fi.keys()))
    print("n floats", len(fi["float_features"]), "n cats", len(fi["categorical_features"]), "n ctrs", len(fi["ctrs"]), "n ctr_data", len(d["ctr_data"]))
    print("float keys", sorted(fi["float_features"][0].keys()))
    print("cat entries:")
    for c in fi["categorical_features"]:
        print("  ", {k: (v if k != "values" else v) for k, v in c.items()})
    print("ctr keys", sorted(fi["ctrs"][0].keys()))
    for c in fi["ctrs"][:4]:
        print("  ctr", {k: v for k, v in c.items() if k not in ("borders",)})
    print("ctr element counts", sorted(set(len(c["elements"]) for c in fi["ctrs"])))
    print("ctr element types", sorted(set(e["combination_element"] for c in fi["ctrs"] for e in c["elements"])))
    print("ctr types", sorted(set(c.get("ctr_type", c.get("type")) for c in fi["ctrs"])))
    print("identifiers unique", len(set(c["identifier"] for c in fi["ctrs"])), "vs", len(d["ctr_data"]))
    print("ctr_data keys match", set(c["identifier"] for c in fi["ctrs"]) == set(d["ctr_data"].keys()))
    print("ctr_data table keys", sorted(next(iter(d["ctr_data"].values())).keys()))
    print("hash_strides", sorted(set(t["hash_stride"] for t in d["ctr_data"].values())))
    print("ctr types field sample", [{k: v for k, v in c.items() if k not in ("elements", "borders", "identifier")} for c in fi["ctrs"][:2]])
    print("scale_and_bias", d["scale_and_bias"])
    print("tree count", len(d["trees"]))
    # inspect nodes
    splits = {}
    leaves = set()
    depths = {}

    def walk(n, depth=0):
        if "split" not in n:
            leaves.update(n.keys())
            depths[depth] = depths.get(depth, 0) + 1
            return
        s = n["split"]
        splits.setdefault(s["split_type"], s)
        walk(n["left"], depth + 1)
        walk(n["right"], depth + 1)

    for t in d["trees"]:
        walk(t)
    print("leaf keys", leaves, "max depth", max(depths), "leaf depths", sorted(depths.items()))
    print("splits", {k: {kk: vv for kk, vv in v.items()} for k, v in splits.items()})

cat_hashes = json.loads(Path("cat_hashes.json").read_text())
print("cat_hashes n", len(cat_hashes), "min", min(cat_hashes.values()), "max", max(cat_hashes.values()))
import pandas as pd
df = pd.read_parquet("data/processed/qr_payments_algeria.parquet")
cat_cols = ["channel", "merchant_sector_naa", "merchant_wilaya", "scf_revenue_account", "payer_home_wilaya", "ip_wilaya", "device_os"]
vals = set()
for k in cat_cols:
    vals.update(str(v) for v in df[k].astype(str).unique())
print("dataset cat values", len(vals), "missing hashes", sorted(v for v in vals if v not in cat_hashes))
print("extra hashes", sorted(k for k in cat_hashes if k not in vals))
print("cat values per col", {k: sorted(str(v) for v in df[k].astype(str).unique()) for k in cat_cols})
