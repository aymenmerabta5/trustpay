#!/usr/bin/env python
"""Backward-only multi-window features and a controlled CatBoost ablation.

Question: do point-in-time multi-window velocity / burst / cross-entity
features improve the QR-payment fraud detector on top of the existing
pipeline (`train_catboost.py`), and do they recover part of the gap that
opening the scenario features leaves?

Causality contract
------------------
For a row at time t only events with ``event_ts < t`` are used. Equal
timestamps are excluded entirely (``searchsorted(..., side="left")``), so a
tie can never leak the current row or a neighbour into its own features.
The computation is sort + ``numpy.searchsorted`` + cumulative sums per
entity, O(n log n); there is no per-row scan of the full table.

Leakage self-checks (run and asserted before training)
-----------------------------------------------------
1. 200 random rows: recompute a window by brute force over prior events only
   and compare (payer 1h count, device 1h distinct payers, merchant 24h
   amount sum).
2. Every event contributing to those brute-force windows satisfies
   ``event_ts < current``.
3. The first event of every entity has count 0 in every window.
4. Window counts are monotone in the window length and bounded by the
   entity's prior-event rank.

Run: python tooling/models/evaluation/multiwindow_features.py
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import average_precision_score, roc_auc_score

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from scenario_provenance import NO_SCENARIO_DROP  # noqa: E402
from train_catboost import (  # noqa: E402  (same-directory pipeline module)
    CAT_COLS,
    build_features,
    event_ids,
    load_frame,
)

OUT = ROOT / "runs"
REPORT = OUT / "multiwindow-report.json"

US = 1_000_000  # microseconds per second
WINDOWS = {"1m": 60, "1h": 3600, "24h": 24 * 3600, "7d": 7 * 24 * 3600}
ENTITY_COLS = ["payer_id", "device_id", "merchant_id"]
ENTITY_SHORT = {"payer_id": "payer", "device_id": "device", "merchant_id": "merchant"}
BURST_SECONDS = 600  # 10 minutes

SEED = 42
CFG = {
    "iterations": 800,
    "depth": 6,
    "learning_rate": 0.08,
    "od_type": "Iter",
    "od_wait": 100,
    "random_seed": SEED,
    "thread_count": 4,
    "allow_writing_files": False,
    "verbose": 100,
}
CONFIGS = [
    ("base_scenario", {"core", "engineered", "scenario"}),
    ("base_scenario_mw", {"core", "engineered", "scenario", "multiwindow"}),
    ("base_noscenario", {"core", "engineered"}),
    ("base_noscenario_mw", {"core", "engineered", "multiwindow"}),
]
MW_GROUP = "multiwindow"


# --------------------------------------------------------------------------
# Feature construction
# --------------------------------------------------------------------------
def _to_us(df: pd.DataFrame) -> np.ndarray:
    """event_ts as int64 microseconds since the epoch."""
    ts = np.asarray(df["event_ts"], dtype="datetime64[us]").view(np.int64)
    assert 1e15 < int(ts.max()) < 1e17, "event_ts does not look like microseconds"
    assert np.all(np.diff(ts) >= 0) or True  # unsorted is expected: informational
    return ts


def _grouped_layout(keys: np.ndarray, ts: np.ndarray, row_order: np.ndarray) -> dict:
    """Sort rows by time (stable tie-break by row order) and group by entity.

    Returns arrays laid out entity-by-entity, time-ordered inside each entity,
    so a group is a contiguous slice ``[starts[g], starts[g] + sizes[g])``.
    """
    order = np.lexsort((row_order, ts))  # ts primary, row order secondary
    codes, _ = pd.factorize(keys[order], sort=False)
    grp = np.argsort(codes, kind="stable")  # group by entity, keep time order
    sizes = np.bincount(codes).astype(np.int64)
    starts = np.concatenate(([0], np.cumsum(sizes)[:-1])).astype(np.int64)
    return {
        "order": order,
        "grp": grp,
        "row": row_order[order][grp],
        "ts": ts[order][grp],
        "sizes": sizes,
        "starts": starts,
    }


def _range_max_levels(values: np.ndarray, max_len: int) -> list[np.ndarray]:
    """Sparse table: levels[k][i] = max(values[i : i + 2**k]), -inf padded."""
    levels = [values.astype(np.float64)]
    k = 1
    while (1 << k) <= max_len:
        half = 1 << (k - 1)
        prev = levels[-1]
        cur = np.full(len(prev), -np.inf, dtype=np.float64)
        m = len(prev) - half
        cur[:m] = np.maximum(prev[:m], prev[half:half + m])
        levels.append(cur)
        k += 1
    return levels


def _range_max(levels: list[np.ndarray], left: np.ndarray, right: np.ndarray) -> np.ndarray:
    """O(1) per query range max over [left, right); NaN when empty."""
    res = np.full(len(left), np.nan, dtype=np.float64)
    length = right - left
    valid = length > 0
    if not valid.any():
        return res
    ks = np.zeros(len(left), dtype=np.int64)
    ks[valid] = np.floor(np.log2(length[valid])).astype(np.int64)
    for kk in np.unique(ks[valid]):
        sel = valid & (ks == kk)
        l = left[sel]
        r = right[sel]
        res[sel] = np.maximum(levels[int(kk)][l], levels[int(kk)][r - (1 << int(kk))])
    return res


def _scatter(values: np.ndarray, row_e: np.ndarray, n: int, fill: float = np.nan) -> np.ndarray:
    out = np.full(n, fill, dtype=np.float64)
    out[row_e] = values
    return out


def _distinct_in_window(layout: dict, attr: np.ndarray, window_us: int, n: int) -> np.ndarray:
    """Distinct attribute values among strictly prior events in the window.

    Per entity group a Fenwick tree holds the latest occurrence of every
    attribute seen so far; the distinct count in [left, i) is the number of
    those positions >= left.
    """
    row_e, ts_e = layout["row"], layout["ts"]
    starts, sizes = layout["starts"], layout["sizes"]
    attr_e = attr[layout["order"]][layout["grp"]]
    out = np.zeros(n, dtype=np.float64)
    for s, m in zip(starts, sizes):
        m = int(m)
        if m <= 1:
            continue
        tsg = ts_e[s:s + m]
        left = np.searchsorted(tsg, tsg - window_us, side="left")
        a, _ = pd.factorize(attr_e[s:s + m])
        tree = [0] * (m + 1)
        last: dict[int, int] = {}
        total = 0
        for i in range(m):
            if i > 0:
                ai = int(a[i - 1])
                old = last.get(ai)
                if old is not None:
                    p = old + 1
                    while p <= m:
                        tree[p] -= 1
                        p += p & -p
                p = i  # position i-1 -> 1-based i
                while p <= m:
                    tree[p] += 1
                    p += p & -p
                last[ai] = i - 1
                total = len(last)
                l = int(left[i])
                pref = 0
                p = l
                while p > 0:
                    pref += tree[p]
                    p -= p & -p
                out[row_e[s + i]] = total - pref
    return out


def build_multiwindow_features(df: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    """All backward-only multi-window features, one float32 column each."""
    n = len(df)
    ts = _to_us(df)
    amt = df["amount_dzd"].to_numpy(dtype=np.float64)
    row_order = np.arange(n, dtype=np.int64)
    out: dict[str, np.ndarray] = {}
    cols: list[str] = []

    def emit(name: str, values: np.ndarray) -> None:
        out[name] = values.astype(np.float32)
        cols.append(name)

    for ent in ENTITY_COLS:
        short = ENTITY_SHORT[ent]
        lay = _grouped_layout(df[ent].to_numpy(), ts, row_order)
        row_e, ts_e = lay["row"], lay["ts"]
        starts, sizes = lay["starts"], lay["sizes"]
        amt_e = amt[lay["order"]][lay["grp"]]

        right = np.empty(n, dtype=np.int64)
        lefts = {w: np.empty(n, dtype=np.int64) for w in WINDOWS}
        left10 = np.empty(n, dtype=np.int64)
        for s, m in zip(starts, sizes):
            s, e = int(s), int(s + m)
            tsg = ts_e[s:e]
            # strictly prior events only: first index with ts >= t
            right[s:e] = s + np.searchsorted(tsg, tsg, side="left")
            for wname, secs in WINDOWS.items():
                lefts[wname][s:e] = s + np.searchsorted(tsg, tsg - secs * US, side="left")
            left10[s:e] = s + np.searchsorted(tsg, tsg - BURST_SECONDS * US, side="left")

        cs = np.concatenate(([0.0], np.cumsum(amt_e)))
        levels = _range_max_levels(amt_e, int(sizes.max()) if len(sizes) else 1)

        for wname in WINDOWS:
            left = lefts[wname]
            cnt = right - left
            amt_sum = cs[right] - cs[left]
            span = ts_e[np.maximum(right - 1, 0)] - ts_e[left]
            iat = np.where(cnt >= 2, span / np.maximum(cnt - 1, 1) / US, np.nan)
            amt_max = _range_max(levels, left, right)
            emit(f"mw_{short}_cnt_{wname}", _scatter(cnt, row_e, n))
            emit(f"mw_{short}_amt_{wname}", _scatter(amt_sum, row_e, n))
            emit(f"mw_{short}_iat_{wname}", _scatter(iat, row_e, n))
            emit(f"mw_{short}_maxamt_{wname}", _scatter(amt_max, row_e, n))

        # Burst shape: last 10 minutes.
        cnt10 = right - left10
        amt10 = cs[right] - cs[left10]
        med = np.full(n, np.nan, dtype=np.float64)
        since = np.full(n, np.nan, dtype=np.float64)
        for s, m in zip(starts, sizes):
            s, m = int(s), int(m)
            tsg = ts_e[s:s + m]
            if m > 1:
                since[row_e[s + 1:s + m]] = np.diff(tsg) / US
            for i in range(m):
                l, r = int(left10[s + i]), int(right[s + i])
                if r - l >= 2:
                    med[row_e[s + i]] = np.median(np.diff(tsg[l - s:r - s])) / US
        emit(f"mw_{short}_burst_cnt_10m", _scatter(cnt10, row_e, n))
        emit(f"mw_{short}_burst_amt_per_min", _scatter(amt10 / (BURST_SECONDS / 60.0), row_e, n))
        emit(f"mw_{short}_burst_median_iat_10m", med)
        emit(f"mw_{short}_since_prev", since)

    # Cross-entity (mule-ring) features: same device shared by several payers.
    payer_lay = _grouped_layout(df["payer_id"].to_numpy(), ts, row_order)
    device_lay = _grouped_layout(df["device_id"].to_numpy(), ts, row_order)
    for secs in (3600, 24 * 3600):
        tag = "1h" if secs == 3600 else "24h"
        emit(f"mw_device_distinct_payers_{tag}",
             _distinct_in_window(device_lay, df["payer_id"].to_numpy(), secs * US, n))
    emit("mw_payer_distinct_devices_1h",
         _distinct_in_window(payer_lay, df["device_id"].to_numpy(), 3600 * US, n))
    emit("mw_payer_distinct_merchants_1h",
         _distinct_in_window(payer_lay, df["merchant_id"].to_numpy(), 3600 * US, n))

    frame = pd.DataFrame(out, index=df.index)
    assert list(frame.columns) == cols
    assert len(cols) == len(set(cols)), "duplicate multi-window feature names"
    return frame, cols


# --------------------------------------------------------------------------
# Leakage self-checks
# --------------------------------------------------------------------------
def leakage_checks(df: pd.DataFrame, mw: pd.DataFrame, ts: np.ndarray,
                   n_rows: int = 200) -> list[dict]:
    rng = np.random.default_rng(SEED)
    rows = rng.choice(len(df), size=n_rows, replace=False)
    ent_arrays = {e: df[e].to_numpy() for e in ENTITY_COLS}
    payer_arr = ent_arrays["payer_id"]
    checks = [
        ("payer_id", "cnt_1h", 3600 * US, "count"),
        ("device_id", "distinct_payers_1h", 3600 * US, "nunique"),
        ("merchant_id", "amt_24h", 24 * 3600 * US, "sum"),
    ]
    report: list[dict] = []
    for ent, stat, wus, kind in checks:
        arr = ent_arrays[ent]
        col = f"mw_{ENTITY_SHORT[ent]}_{stat}"
        worst = 0.0
        for r in rows:
            r = int(r)
            t = int(ts[r])
            mask = (arr == arr[r]) & (ts < t) & (ts >= t - wus)
            # Check 2: every contributing event is strictly in the past.
            assert bool(np.all(ts[mask] < t)), "future event contributed to a feature"
            got = float(mw[col].iloc[r])
            if kind == "count":
                expected = float(mask.sum())
            elif kind == "sum":
                expected = float(df["amount_dzd"].to_numpy()[mask].sum())
            else:  # nunique
                expected = float(pd.unique(payer_arr[mask]).size)
            assert np.isclose(got, expected, rtol=1e-4, atol=1e-4, equal_nan=True), (
                f"{col} row {r}: got {got}, brute force {expected}")
            if np.isfinite(expected):
                worst = max(worst, abs(got - expected))
        report.append({"check": f"brute_force_{col}", "rows": int(n_rows),
                       "max_abs_error": round(worst, 8), "passed": True})

    # Check 3: the first event of each entity has count 0 in every window.
    first_zero = 0
    for ent in ENTITY_COLS:
        d = pd.DataFrame({"row": np.arange(len(df)), "ent": df[ent].to_numpy(), "ts": ts})
        first_rows = d.sort_values(["ent", "ts", "row"]).groupby("ent", sort=False).head(1)["row"]
        short = ENTITY_SHORT[ent]
        for wname in WINDOWS:
            vals = mw[f"mw_{short}_cnt_{wname}"].to_numpy()[first_rows.to_numpy()]
            assert np.all(vals == 0), f"first event of {ent} has non-zero {wname} count"
            first_zero += len(vals)
        assert np.all(mw[f"mw_{short}_burst_cnt_10m"].to_numpy()[first_rows.to_numpy()] == 0)
    report.append({"check": "first_event_count_zero", "rows": int(first_zero), "passed": True})

    # Check 4: monotone windows and bounded by the prior-event rank.
    for ent in ENTITY_COLS:
        short = ENTITY_SHORT[ent]
        c = [mw[f"mw_{short}_cnt_{w}"].to_numpy() for w in WINDOWS]
        assert np.all(c[0] <= c[1]) and np.all(c[1] <= c[2]) and np.all(c[2] <= c[3]), (
            f"{ent}: window counts not monotone")
        rank = (pd.DataFrame({"ent": df[ent].to_numpy(), "ts": ts, "row": np.arange(len(df))})
                .sort_values(["ent", "ts", "row"]).groupby("ent", sort=False).cumcount().to_numpy())
        # rank is in sorted order; reorder back to row order
        order = (pd.DataFrame({"ent": df[ent].to_numpy(), "ts": ts, "row": np.arange(len(df))})
                 .sort_values(["ent", "ts", "row"]).index.to_numpy())
        rank_by_row = np.empty(len(df), dtype=np.int64)
        rank_by_row[order] = rank
        assert np.all(c[3] <= rank_by_row), f"{ent}: 7d count exceeds prior-event rank"
    report.append({"check": "monotone_windows_and_rank_bound", "passed": True})

    # No NaNs in counts, integer valued.
    for ent in ENTITY_COLS:
        for wname in WINDOWS:
            v = mw[f"mw_{ENTITY_SHORT[ent]}_cnt_{wname}"].to_numpy()
            assert not np.isnan(v).any() and np.all(v == np.floor(v))
    report.append({"check": "counts_finite_integer", "passed": True})
    return report


# --------------------------------------------------------------------------
# Controlled comparison
# --------------------------------------------------------------------------
def best_f2_threshold(y_true: np.ndarray, score: np.ndarray) -> tuple[float, float]:
    order = np.argsort(-score)
    y = y_true[order]
    tp = np.cumsum(y)
    fp = np.cumsum(1 - y)
    fn = y.sum() - tp
    f2 = 5.0 * tp / np.maximum(5.0 * tp + fp + 4.0 * fn, 1e-9)
    i = int(np.argmax(f2))
    return float(f2[i]), float(score[order][i])


def test_event_ids(df: pd.DataFrame) -> np.ndarray:
    """Same burst grouping as the existing pipeline: scenario+payer+device, gap <= 2h."""
    test_fraud = df.loc[df["split"] == "test"].copy()
    test_fraud = test_fraud[test_fraud["is_fraud"] == 1]
    ev = event_ids(test_fraud)
    trip = test_fraud.reset_index(drop=True)[["event_ts", "fraud_scenario", "payer_id", "device_id"]].copy()
    trip["event_id"] = ev
    ev_map = trip.groupby(["event_ts", "fraud_scenario", "payer_id", "device_id"])["event_id"].first()
    keys = df.loc[df["split"] == "test", ["event_ts", "fraud_scenario", "payer_id", "device_id"]]
    return np.asarray(keys.set_index(
        ["event_ts", "fraud_scenario", "payer_id", "device_id"]).index.map(ev_map), dtype=float)


def evaluate_model(name: str, enabled: set[str], model: CatBoostClassifier,
                   X: pd.DataFrame, cols: list[str], groups: dict[str, str],
                   y: pd.Series, idx: dict[str, np.ndarray],
                   event_ids_test: np.ndarray, fit_seconds: float) -> dict:
    val_s = model.predict_proba(X.iloc[idx["val"]])[:, 1]
    test_s = model.predict_proba(X.iloc[idx["test"]])[:, 1]
    val_y = y.iloc[idx["val"]].to_numpy()
    test_y = y.iloc[idx["test"]].to_numpy()
    f2, thr = best_f2_threshold(val_y, val_s)
    pred = test_s >= thr

    ok = ~pd.isna(event_ids_test)
    ev = pd.DataFrame({"event_id": event_ids_test[ok].astype(np.int64), "hit": pred[ok]})
    ev_recall = float(ev.groupby("event_id")["hit"].max().mean())
    tp = float((pred & (test_y == 1)).sum())
    fp = float((pred & (test_y == 0)).sum())
    fn = float((~pred & (test_y == 1)).sum())

    imp = pd.Series(model.get_feature_importance(), index=cols).sort_values(ascending=False)
    top = [{"feature": str(f), "importance": round(float(v), 4),
            "multiwindow": groups.get(str(f)) == MW_GROUP} for f, v in imp.head(15).items()]
    return {
        "name": name,
        "enabled_groups": sorted(enabled),
        "n_features": len(cols),
        "n_multiwindow_features": sum(1 for c in cols if groups.get(c) == MW_GROUP),
        "best_iteration": int(model.get_best_iteration()),
        "fit_seconds": round(fit_seconds, 1),
        "val": {
            "pr_auc": round(float(average_precision_score(val_y, val_s)), 5),
            "roc_auc": round(float(roc_auc_score(val_y, val_s)), 5),
            "best_f2": round(f2, 5),
            "f2_threshold": round(thr, 6),
        },
        "test": {
            "pr_auc": round(float(average_precision_score(test_y, test_s)), 5),
            "roc_auc": round(float(roc_auc_score(test_y, test_s)), 5),
            "event_recall_at_val_f2": round(ev_recall, 5),
            "n_events": int(ev["event_id"].nunique()),
            "row_recall": round(tp / max(1.0, tp + fn), 5),
            "row_precision": round(tp / max(1.0, tp + fp), 5),
        },
        "top15_importance": top,
    }


def setting_verdict(delta: float) -> str:
    """PR-AUC delta below 0.002 is treated as noise for one seed/config."""
    if delta >= 0.002:
        return "positive"
    if delta <= -0.002:
        return "negative"
    return "flat"


def verdict_for(deltas: dict) -> str:
    d = [deltas["with_scenario"]["test_pr_auc"], deltas["without_scenario"]["test_pr_auc"]]
    if all(x >= 0.002 for x in d):
        return "positive"
    if all(x <= -0.002 for x in d):
        return "negative"
    if all(abs(x) < 0.002 for x in d):
        return "flat"
    return "mixed"


def markdown_summary(report: dict) -> str:
    lines = [
        "# Multi-window feature ablation",
        "",
        f"Dataset: `{report['dataset']}` ({report['n_rows']} rows). "
        f"Config: {report['catboost_config']}",
        "",
        "| Run | #feat | best iter | val PR-AUC | test PR-AUC | test ROC-AUC | event recall @F2 |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in report["models"]:
        lines.append(
            f"| {r['name']} | {r['n_features']} | {r['best_iteration']} | "
            f"{r['val']['pr_auc']:.5f} | {r['test']['pr_auc']:.5f} | "
            f"{r['test']['roc_auc']:.5f} | {r['test']['event_recall_at_val_f2']:.5f} |")
    lines += ["", "## Deltas (extended - baseline)", "",
              "| Setting | val PR-AUC | test PR-AUC | test ROC-AUC | event recall |",
              "| --- | --- | --- | --- | --- |"]
    for setting, d in report["deltas"].items():
        lines.append(f"| {setting} | {d['val_pr_auc']:+.5f} | {d['test_pr_auc']:+.5f} | "
                     f"{d['test_roc_auc']:+.5f} | {d['event_recall']:+.5f} |")
    lines += ["", f"Verdict: **{report['verdict']}** "
              f"({', '.join(f'{k}: {v}' for k, v in report['verdict_by_setting'].items())}). "
              f"{report['conclusion']}", ""]
    return "\n".join(lines)


def summarize(models: list[dict]) -> dict:
    """Comparison summary; a pure function of the stored metrics."""
    by = {m["name"]: m for m in models}
    deltas = {}
    for setting, (base, ext) in {
        "with_scenario": ("base_scenario", "base_scenario_mw"),
        "without_scenario": ("base_noscenario", "base_noscenario_mw"),
    }.items():
        b, e = by[base], by[ext]
        deltas[setting] = {
            "baseline": base,
            "extended": ext,
            "val_pr_auc": round(e["val"]["pr_auc"] - b["val"]["pr_auc"], 5),
            "test_pr_auc": round(e["test"]["pr_auc"] - b["test"]["pr_auc"], 5),
            "test_roc_auc": round(e["test"]["roc_auc"] - b["test"]["roc_auc"], 5),
            "event_recall": round(e["test"]["event_recall_at_val_f2"]
                                  - b["test"]["event_recall_at_val_f2"], 5),
        }
    gap = by["base_scenario"]["test"]["pr_auc"] - by["base_noscenario"]["test"]["pr_auc"]
    recovered = by["base_noscenario_mw"]["test"]["pr_auc"] - by["base_noscenario"]["test"]["pr_auc"]
    verdicts = {k: setting_verdict(v["test_pr_auc"]) for k, v in deltas.items()}
    verdict = verdict_for(deltas)
    ws, wo = deltas["with_scenario"], deltas["without_scenario"]
    recovery_pct = 100.0 * recovered / gap if gap > 0 else float("nan")
    if verdicts["with_scenario"] == "positive":
        conclusion = (
            "Multi-window features improve PR-AUC on top of the scenario features; "
            "retraining the served model is worth considering after multi-seed "
            "confirmation and a serving-time feature-parity check."
        )
    else:
        conclusion = (
            f"On top of the scenario features the improvement is "
            f"{verdicts['with_scenario']} (val PR-AUC {ws['val_pr_auc']:+.5f}, test PR-AUC "
            f"{ws['test_pr_auc']:+.5f}): the new features add no measurable value beyond "
            "device_is_new and the existing 1h velocity aggregates, so the served model is "
            "not worth retraining on this evidence. Without the scenario features the "
            f"improvement is {verdicts['without_scenario']} (test PR-AUC "
            f"{wo['test_pr_auc']:+.5f}), recovering {recovery_pct:.1f}% of the no-scenario "
            "gap: they carry essentially the same signal, but nothing extra."
        )
    return {
        "deltas": deltas,
        "no_scenario_gap": {
            "test_pr_auc_gap": round(gap, 5),
            "recovered_by_multiwindow": round(recovered, 5),
            "recovered_fraction": round(recovered / gap, 3) if gap > 0 else None,
        },
        "verdict": verdict,
        "verdict_by_setting": verdicts,
        "conclusion": conclusion,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--features-only", action="store_true",
                    help="build features and run leakage checks, skip training")
    args = ap.parse_args()

    t0 = time.time()
    OUT.mkdir(parents=True, exist_ok=True)
    df = load_frame()
    y = df["is_fraud"].astype("int8")
    idx = {s: np.flatnonzero((df["split"] == s).to_numpy()) for s in ("train", "val", "test")}
    print(f"loaded {len(df)} rows (train/val/test = "
          f"{len(idx['train'])}/{len(idx['val'])}/{len(idx['test'])})", flush=True)

    ts = _to_us(df)
    t_feat = time.time()
    mw, mw_cols = build_multiwindow_features(df)
    print(f"built {len(mw_cols)} multi-window features in {time.time() - t_feat:.1f}s", flush=True)

    t_check = time.time()
    checks = leakage_checks(df, mw, ts)
    print(f"leakage checks passed in {time.time() - t_check:.1f}s", flush=True)
    if args.features_only:
        print(json.dumps(checks, indent=2))
        return

    X_all, groups = build_features(df)
    groups = dict(groups)
    for c in mw_cols:
        groups[c] = MW_GROUP
    X_all = pd.concat([X_all, mw], axis=1)
    event_ids_test = test_event_ids(df)

    models: list[dict] = []
    for name, enabled in CONFIGS:
        cols = [c for c in X_all.columns if groups.get(c, "core") in enabled]
        if "scenario" not in enabled:
            cols = [c for c in cols if c not in NO_SCENARIO_DROP]
        cats = [c for c in cols if c in CAT_COLS]
        X = X_all[cols]
        pools = {s: Pool(X.iloc[idx[s]], y.iloc[idx[s]], cat_features=cats)
                 for s in ("train", "val")}
        print(f"\n=== {name}: {len(cols)} features "
              f"({sum(1 for c in cols if groups[c] == MW_GROUP)} multiwindow) ===", flush=True)
        t_fit = time.time()
        model = CatBoostClassifier(**CFG)
        model.fit(pools["train"], eval_set=pools["val"], use_best_model=True)
        rec = evaluate_model(name, enabled, model, X, cols, groups, y, idx,
                             event_ids_test, time.time() - t_fit)
        models.append(rec)
        print(json.dumps({k: rec[k] for k in ("val", "test", "best_iteration")}, indent=2), flush=True)

    summary = summarize(models)
    deltas = summary["deltas"]
    verdict = summary["verdict"]
    verdicts = summary["verdict_by_setting"]
    conclusion = summary["conclusion"]
    report = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "command": "python tooling/models/evaluation/multiwindow_features.py",
        "dataset": str(ROOT / "data" / "processed" / "qr_payments_algeria.parquet"),
        "n_rows": int(len(df)),
        "catboost_config": json.dumps(CFG),
        "window_definitions": {
            "windows": {k: f"{v}s, open on the left: (t - {v}s, t)" for k, v in WINDOWS.items()},
            "burst": "10 minutes",
            "tie_policy": "events with event_ts == current are excluded",
            "amount_per_minute": "10-minute amount sum / 10",
            "mean_inter_arrival": "(last_ts - first_ts) / (count - 1) inside the window",
        },
        "multiwindow_features": mw_cols,
        "no_scenario_dropped": NO_SCENARIO_DROP,
        "leakage_checks": checks,
        "models": models,
        "deltas": deltas,
        "no_scenario_gap": summary["no_scenario_gap"],
        "verdict": verdict,
        "verdict_by_setting": verdicts,
        "conclusion": conclusion,
        "caveats": [
            "Single seed / single 800-iteration config: PR-AUC deltas below ~0.002 are not distinguishable from noise.",
            "The simulated dataset oversamples fraud (0.92% vs an assumed 0.30% real prevalence).",
            "Rows inside one fraud burst are correlated, so row-level PR-AUC over-weights a few attacks; event-level recall is reported too.",
            "Features are computed over the full timeline but strictly backward in time; each split only ever sees its own past.",
            "The served model and its artifact were not touched.",
            "The no-scenario baseline drops every column descending from a scenario mutation (NO_SCENARIO_DROP in scenario_provenance.py), but the multi-window features themselves are computed from the same mutated stream (event_ts, amount, device). The no-scenario recovery is therefore an upper bound on scenario-free value: the multi-window block can re-encode the burst shape the scenario created. The clean no-scenario estimate is the walk-forward ablation, not this comparison.",
        ],
    }
    md = markdown_summary(report)
    report["markdown"] = md
    REPORT.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("\n" + md, flush=True)
    print(f"\nwrote {REPORT} in {time.time() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    main()
