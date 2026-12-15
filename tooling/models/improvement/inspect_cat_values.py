import json
from pathlib import Path
d = json.loads(Path("versions/v2_ratios/model.json").read_text())
fi = d["features_info"]
for c in fi["categorical_features"]:
    print(c)
print("sum float borders", sum(len(f["borders"]) for f in fi["float_features"]))
print("sum ctr borders", sum(len(c["borders"]) for c in fi["ctrs"]))
print("n ctr defs", len(fi["ctrs"]))
print("first ctr identifiers", [c["identifier"] for c in fi["ctrs"][:3]])
print("ctr_data keys sample", list(d["ctr_data"].keys())[:5])
print("model params one_hot?")
p = d.get("model_info", {}).get("params", {})
print(json.dumps(p)[:1000] if p else None)
print("train info keys", d.get("model_info", {}).get("training", {}).keys())
print("output_options", d.get("model_info", {}).get("output_options"))
