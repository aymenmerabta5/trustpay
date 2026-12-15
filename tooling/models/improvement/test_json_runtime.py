"""Prototype JSON CatBoost runtime and compare against model.cbm predictions."""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool

from harness import build_features, load_experiment_frame, CAT_COLS

MASK = (1 << 64) - 1
MAGIC = 0x4906BA494954CB65


def calc_hash(a: int, b: int) -> int:
    return (MAGIC * (((a & MASK) + MAGIC * (b & MASK)) & MASK)) & MASK


def build_eval_model(model_json: Path, cat_hashes: dict[str, int]) -> dict:
    d = json.loads(model_json.read_text())
    fi = d["features_info"]
    floats = fi["float_features"]
    cats = fi["categorical_features"]
    ctrs = fi["ctrs"]
    # split_index -> ctr def index using cumulative border counts
    ctr_split_ranges = []
    cursor = 0
    for j, c in enumerate(ctrs):
        n = len(c["borders"])
        ctr_split_ranges.append((cursor, cursor + n, j))
        cursor += n
    return {
        "raw": d,
        "floats": floats,
        "cats": cats,
        "ctrs": ctrs,
        "cat_hashes": cat_hashes,
        "trees": d["trees"],
        "scale": float(d["scale_and_bias"][0]),
        "bias": float(d["scale_and_bias"][1][0]),
        "ctr_tables": {},
        "ctr_split_ranges": ctr_split_ranges,
        "ctr_base_split": None,
    }


def prepare_ctr_tables(m: dict) -> None:
    raw = m["raw"]
    # find first online ctr split_index; map offsets relative to base? use borders index
    # In catboost JSON, ctr split_index = (float border count + onehot values count) + cumulative ctr border index.
    max_float_split = -1
    for f in m["floats"]:
        pass
    # Compute base from features_info: sum float borders + sum onehot values
    # (onehot values list present on some categorical features; if absent count one split? inspect below)
    # We'll determine base from observed OnlineCtr split indexes instead.
    first_ctr_split = None
    def walk(node):
        nonlocal first_ctr_split
        if "split" not in node:
            return
        sp = node["split"]
        if sp["split_type"] == "OnlineCtr":
            if first_ctr_split is None or sp["split_index"] < first_ctr_split:
                first_ctr_split = sp["split_index"]
        walk(node["left"]); walk(node["right"])
    for t in m["trees"]:
        walk(t)
    m["first_ctr_split"] = first_ctr_split
    for ident, table in raw["ctr_data"].items():
        stride = int(table["hash_stride"])
        hm = table["hash_map"]
        parsed = {}
        for i in range(0, len(hm), stride):
            key = str(hm[i])
            parsed[key] = hm[i + 1 : i + stride]
        m["ctr_tables"][ident] = {
            "stride": stride,
            "counter_denominator": table.get("counter_denominator", 0),
            "rows": parsed,
        }


def ctr_value(m: dict, ctr: dict, cat_values: dict[int, str]) -> float:
    elements = ctr["elements"]
    result = 0
    for el in elements:
        if el["combination_element"] == "cat_feature_value":
            val = cat_values.get(int(el["cat_feature_index"]), "")
            h = m["cat_hashes"].get(val)
            if h is None:
                # unknown -> max uint64 sentinel, matches JS unknown? For now use -1 masked.
                h = -1
            result = calc_hash(result, int(h))
        else:
            raise NotImplementedError(el)
    table = m["ctr_tables"][ctr["identifier"]]
    row = table["rows"].get(str(result))
    if row is None:
        row = table["rows"].get(str(MASK), [0] * (table["stride"] - 1))
    ctr_type = ctr.get("ctr_type", ctr.get("type"))
    prior_num = float(ctr.get("prior_numerator", 0))
    prior_den = float(ctr.get("prior_denomerator", ctr.get("prior_denominator", 1)))
    scale = float(ctr.get("scale", 1))
    shift = float(ctr.get("shift", 0))
    if ctr_type in ("Counter", "FeatureFreq"):
        count = float(row[0])
        denom = float(table["counter_denominator"])
        val = (count + prior_num) / (denom + prior_den)
    elif ctr_type in ("Borders", "Buckets"):
        # JSON hash_map stores [negative/class0, positive/class1] per key.
        negative, positive = float(row[0]), float(row[1])
        total = negative + positive
        val = (positive + prior_num) / (total + prior_den)
    else:
        raise NotImplementedError(ctr_type)
    return (val + shift) * scale


def predict_margin(m: dict, row_floats: list[float], row_cats: list[str],
                   float_feature_index_by_name: dict[str, int],
                   ctr_cache: dict) -> float:
    # row_floats indexed by JSON float feature order; row_cats by JSON cat feature order
    cat_vals = {i: v for i, v in enumerate(row_cats)}
    ctr_vals = []
    for c in m["ctrs"]:
        ctr_vals.append(ctr_value(m, c, cat_vals))
    # map ctr split_index to ctr index
    base = m["first_ctr_split"]
    ctr_ranges = m["ctr_split_ranges"]

    def find_ctr(split_index: int) -> int:
        off = split_index - base
        for lo, hi, j in ctr_ranges:
            if lo <= off < hi:
                return j
        raise IndexError((split_index, off))
    float_vals = [float(np.float32(v)) for v in row_floats]
    ctr_cache["ctr_vals"] = ctr_vals
    ctr_cache["find_ctr"] = find_ctr

    def walk(node) -> float:
        if "split" not in node:
            return float(node["value"])
        sp = node["split"]
        st = sp["split_type"]
        if st == "FloatFeature":
            fi = int(sp["float_feature_index"])
            border = float(np.float32(sp["border"]))
            cond = float_vals[fi] > border
        elif st == "OneHotFeature":
            ci = int(sp["cat_feature_index"])
            val = row_cats[ci]
            h = m["cat_hashes"].get(val)
            if h is None:
                h = 0
            cond = (int(h) & 0xFFFFFFFF) == (int(sp["value"]) & 0xFFFFFFFF)
        elif st == "OnlineCtr":
            j = find_ctr(int(sp["split_index"]))
            border = float(np.float32(sp["border"]))
            cond = ctr_vals[j] > border
        else:
            raise NotImplementedError(st)
        return walk(node["right"] if cond else node["left"])

    total = sum(walk(t) for t in m["trees"])
    return m["scale"] * total + m["bias"]


def main() -> None:
    root = Path(".")
    cat_hashes = json.loads((root / "cat_hashes.json").read_text())
    d = json.loads((root / "versions/v2_ratios/model.json").read_text())
    # print first ctr table parsed rows and train channel stats
    fi = d["features_info"]
    # first CTR table summary
    ident0 = fi["ctrs"][0]["identifier"]
    t0 = d["ctr_data"][ident0]
    hm = t0["hash_map"]; stride = t0["hash_stride"]
    print("first ctr", fi["ctrs"][0]["ctr_type"], fi["ctrs"][0]["elements"], "stride", stride)
    for i in range(0, len(hm), stride):
        print("  row", hm[i], hm[i + 1 : i + stride])

    m = build_eval_model(root / "versions/v2_ratios/model.json", cat_hashes)
    prepare_ctr_tables(m)
    print("first_ctr_split", m["first_ctr_split"], "ctr ranges first/last", m["ctr_split_ranges"][:2], m["ctr_split_ranges"][-1])

    df = load_experiment_frame()
    X = build_features(df)
    model = CatBoostClassifier()
    model.load_model(str(root / "versions/v2_ratios/model.cbm"))
    val_idx = np.flatnonzero((df["split"] == "val").to_numpy())
    rng = np.random.default_rng(42)
    sample = rng.choice(val_idx, size=200, replace=False)
    # exact column order from config
    cfg = json.loads((root / "versions/v2_ratios/config.json").read_text()) if (root / "versions/v2_ratios/config.json").exists() else None
    cols = cfg["features"] if cfg and "features" in cfg else None
    if cols is None:
        # build from JSON feature names
        float_by_flat = {f["flat_feature_index"]: f["feature_id"] for f in fi["float_features"]}
        cat_by_flat = {c["flat_feature_index"]: c["feature_id"] for c in fi["categorical_features"]}
        all_by_flat = {**float_by_flat, **cat_by_flat}
        cols = [all_by_flat[i] for i in sorted(all_by_flat)]
    cats = [c["feature_id"] for c in fi["categorical_features"]]
    float_names = [f["feature_id"] for f in fi["float_features"]]
    print("n cols", len(cols), "n floats", len(float_names), "cats", cats)
    Xs = X.loc[sample, cols]
    pool_probs = model.predict_proba(Pool(Xs, cat_features=cats))[:, 1]

    # prepare ordered rows
    row_floats_list = Xs[float_names].to_numpy(dtype=float)
    cat_names_ordered = [fi["categorical_features"][c["feature_index"]]["feature_id"] for c in fi["categorical_features"]]
    row_cats_list = Xs[cat_names_ordered].astype(str).to_numpy()
    # check only single cat elements
    n_multi = sum(1 for c in fi["ctrs"] if len(c["elements"]) != 1 or c["elements"][0]["combination_element"] != "cat_feature_value")
    print("ctr defs non-single-cat", n_multi)
    cache = {}
    probs = []
    for i in range(len(sample)):
        margin = predict_margin(m, list(row_floats_list[i]), list(row_cats_list[i]), {}, cache)
        probs.append(1.0 / (1.0 + math.exp(-margin)))
    probs = np.asarray(probs)
    diff = np.abs(probs - pool_probs)
    print("max diff", diff.max(), "mean", diff.mean(), "n>1e-6", int((diff > 1e-6).sum()))
    for i in np.argsort(-diff)[:5]:
        print(" mismatch", i, probs[i], pool_probs[i], diff[i])


if __name__ == "__main__":
    main()
