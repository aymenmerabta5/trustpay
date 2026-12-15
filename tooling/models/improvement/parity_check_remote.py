import json, sys
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from pathlib import Path
config = json.loads(Path("versions/v3_grid/config.json").read_text())
cols = config["features"]
cats = [c for c in cols if c in set(config["cat_features"])]
model = CatBoostClassifier(); model.load_model("versions/v3_grid/model.cbm")
rows = json.loads(Path("parity_probe.json").read_text())
frame = pd.DataFrame([{c: r["features"][c] for c in cols} for r in rows], columns=cols)
for c in cats:
    frame[c] = frame[c].astype(str)
probs = model.predict_proba(Pool(frame, cat_features=cats))[:, 1]
for r, p in zip(rows, probs):
    print(f"{r['name']}: catboost={p:.12f} ts={r['expectedProbability']:.12f} diff={abs(p-r['expectedProbability']):.3e}")
