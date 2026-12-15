"""Inspect CatBoost JSON export split variants and feature mapping."""
import json
from collections import Counter, defaultdict
from pathlib import Path

d = json.loads(Path("versions/v2_ratios/model.json").read_text())
fi = d["features_info"]
samples = {}
keys_by_type = defaultdict(Counter)
split_indices = defaultdict(dict)
node_leaf_depths = Counter()

def walk(node, depth=0):
    if "split" not in node:
        node_leaf_depths[depth] += 1
        return
    sp = node["split"]
    st = sp["split_type"]
    keys_by_type[st].update(sp.keys())
    if st not in samples:
        samples[st] = sp
    split_indices[st].setdefault("min", sp["split_index"])
    split_indices[st]["max"] = max(split_indices[st].get("max", 0), sp["split_index"])
    walk(node["left"], depth + 1)
    walk(node["right"], depth + 1)

for t in d["trees"]:
    walk(t)

for st, keys in keys_by_type.items():
    print("TYPE", st, "keys", dict(keys), "idx range", split_indices[st])
    print(" sample", json.dumps(samples[st]))
print("leaf depths", node_leaf_depths.most_common(10))
print("max depth", max(node_leaf_depths))
print("ctr feature borders first 3:")
for c in fi["ctrs"][:3]:
    print(" ", {k: v for k, v in c.items() if k != "border"})
    print("  borders", c.get("borders", c.get("border")))
ctr_data = d["ctr_data"]
for k, v in list(ctr_data.items())[:2]:
    print("CTR DATA", k, "hash_stride", v.get("hash_stride"), "counter_denominator", v.get("counter_denominator"), "hash_map len", len(v.get("hash_map", [])))
    hm = v.get("hash_map", [])
    print(" first 12", hm[:12])

# compare number of ctr features in features_info vs tree split indices
print("num ctr defs", len(fi["ctrs"]))
print("total ctr borders", sum(len(c.get("borders", [])) for c in fi["ctrs"]))
print("unique split_index count", len({spidx for st in split_indices for spidx in [split_indices[st]['min']]}))
# collect all split_index values
all_si = set()
def walk2(node):
    if "split" not in node:
        return
    all_si.add(node["split"]["split_index"])
    walk2(node["left"]); walk2(node["right"])
for t in d["trees"]:
    walk2(t)
print("all distinct split_index", len(all_si), "min", min(all_si), "max", max(all_si))
