# Rebuild notes — Algerian QR payment fraud dataset

Repair pass on `build_algeria_dataset.py` after six independent reviews, followed by a full
regeneration of the processed outputs. A second review round found two defects in the first
repair (velocity window unit, negative device ages); both are fixed and documented below.

- **Package:** `tooling/data_collecting`
- **Seed:** 42 (single `numpy.random.default_rng(42)` stream, dedicated seeds for the cap and the device-ID shuffle)
- **Environment:** Windows, Python 3.13, pandas 3.1.2, pyarrow 26.0.1
- **Pre-fix backup:** `C:\Users\Aymen\AppData\Local\Temp\opencode\data_collecting_backup_pre_fixes` (read-only reference, not modified)
- **Regenerated outputs:** `data/processed/qr_payments_algeria.parquet`, `data/processed/hard_cases.parquet`, `data/processed/dataset_stats.json`
- **Not touched by this repair pass:** `scripts/*.py`, `data/reference/*` (content), `data/raw/*`. `data/docs/DATA_CARD.md` was updated separately by the documentation pass (v2 changelog) and now reflects the final rebuild. The build re-extracts the reference CSVs from the raw PDFs, but their SHA-256 hashes were verified identical before/after this pass.

Final output hashes (two consecutive builds produced identical bytes):

| File                          | SHA-256                                                            |
| ----------------------------- | ------------------------------------------------------------------ |
| `qr_payments_algeria.parquet` | `4c7b3b4c79a7092716fafb498b38cf64048bf8738a2be39378066565597acd2d` |
| `hard_cases.parquet`          | `3baa8f483b945ef85c7dd22b5cc368a90084a7f9735a82944573b1ce1838df8b` |
| `dataset_stats.json`          | `82d5d1f3396cda329d520aa0c38352726053f8c5450409a1981186dc36fd32ea` |

All "before" numbers were re-measured independently from the shipped pre-fix parquet (they
reproduce the reviewers' figures); all "after" numbers were measured by an independent verifier
that reads only the shipped parquet.

---

## 1. What changed, by finding

### Finding 1 — label-driven mutation of feature columns

**Before:** `hour_of_day`, `is_night` and `ip_mismatch` were overwritten on fraud rows after the
fact, without changing `event_ts` or `ip_wilaya`. Measured on the shipped table:

- 3,708 rows with `hour_of_day != event_ts.hour` (2,349 fraud). As a fraud marker that stale
  column had 50.7% recall and 63.3% precision against a 1.16% base rate.
- 826 rows where `is_night` disagreed with `event_ts` (748 fraud).
- 355 rows where `ip_mismatch != (ip_wilaya != payer_home_wilaya)` (all 355 fraud).

**After:** `event_ts` and `ip_wilaya` are the single source of truth. Night-time scenarios move the
**timestamp itself** into a night hour (`build_algeria_dataset.py:536-553`), foreign-network
scenarios change `ip_wilaya` (`:556-558`), and `hour_of_day`, `is_night`, `ip_mismatch`,
`geo_mismatch` are derived **once**, at the very end, for every row (`derive_fields`, `:749-756`,
called at `:819`). No derived column is written per scenario any more.

- 0 hour mismatches, 0 night mismatches, 0 ip_mismatch violations, 0 geo_mismatch violations (100.0000% consistent).

### Finding 2 — companion/burst timestamp shifts kept stale hour fields

**Before:** companions were shifted by +2–55 min (fraud) or +1–90 min (legit bursts) while copying
`hour_of_day` from the primary row; this is a subset of the 3,708 stale rows above.

**After:** companions only ever change underlying fields; derived time fields are recomputed from
the final `event_ts` after all rows exist. 0 stale rows. Companion timestamps are clipped to the
dataset period (`PERIOD_END`, `:41`).

Device age is carried consistently with every timestamp shift (fraud companions `:592-594`,
legitimate bursts `:629-630`, night shifts `:544-554`). The implied registration instant is
constant per device to within 0.001 day (the 3-decimal rounding of the stored age), with 0 age
decreases over time.

**Negative-age defect found in the first repair and fixed here:** moving a night-scenario
timestamp backward could leave the device registration _after_ the event, producing
`device_age_days < 0`. In the intermediate build this affected **105 rows / 62 devices, all fraud,
all `device_is_new`, min −0.8335** (a perfect fraud marker). Fix (`:546-553`): if the moved
timestamp would precede registration, new attack devices are re-dated relative to the final
timestamp (fresh 0–2 day age) and real payer devices keep their original timestamp. After the
fix: **0 negative rows**, min age 0.0 (one incidental row at the 0–2 day draw boundary), and
`device_is_new == (device_age_days < 7)` exactly for all 400,000 rows.

### Finding 3 — legitimate hard cases corrupted merchant identity

**Before:** 296 `merchant_id`s carried more than one NAA sector (292 more than one SCF account);
1,485 of the 2,045 legitimate hard rows disagreed with the sector their `merchant_id` has
elsewhere, and 0 of those were fraud.

**After:** `merchant_id -> merchant_sector_naa / merchant_sector_label / scf_revenue_account /
merchant_name / merchant_wilaya` is always copied as one block from the merchant table
(`:633-639`); no existing merchant is ever mutated. 0 identity violations, 0 multi-sector
merchants, 0 multi-account merchants.

### Finding 4 — asymmetric, inaccurate hard-case labels

**Before:**

| hard_case                      | rows  | device_is_new | device age max | amounts         |
| ------------------------------ | ----- | ------------- | -------------- | --------------- |
| `fraud_small_burst_new_device` | 2,474 | 1,394 (56.3%) | 2,705.4 days   | 301.70–2,998.00 |
| `legit_small_burst_new_device` | 2,045 | 2,045 (100%)  | 2.0 days       | 151.00–3,997.29 |

The fraud label was assigned from the scenario name regardless of the 55% device swap.

**After:** hard cases are assigned from the **actual conditions** after all mutations
(`assign_hard_cases`, `:647-658`): 5–9 payments, amount in [100, 5,000] DZD, device younger than
7 days, and the label follows `is_fraud`. Both classes use 5–9 small payments on genuinely new
devices; 240 legitimate burst payers were generated (`LEGIT_BURST_PAYERS`, `:387`).

| hard_case                      | rows  | unique devices | unique payers | device_is_new | device age max | amounts         | burst sizes |
| ------------------------------ | ----- | -------------- | ------------- | ------------- | -------------- | --------------- | ----------- |
| `fraud_small_burst_new_device` | 1,651 | 236            | 235           | 100%          | 2.034 days     | 148.29–3,976.96 | 5–9         |
| `legit_small_burst_new_device` | 1,699 | 240            | 239           | 100%          | 2.045 days     | 148.86–3,982.06 | 5–9         |

Condition check on the shipped table: 100% of hard rows satisfy the stated conditions. (The
amount range is checked before the final mean calibration; it is re-verified afterwards and all
hard amounts stay inside [100, 5,000].)

### Finding 5 — device_id encoded the label

**Before:** `D-NEW-*` on 2,287 rows (all fraud), `D-LEGIT-*` on 2,045 rows (all legit), plus
payer-derived `D2-P…` keys.

**After:** generation uses internal keys only; the final table gets opaque `D-000001…D-064837`
IDs assigned in **shuffled** order (`opacify_device_ids`, `:679-690`, called at `:815`), so the
numeric range does not encode either the payer block or the scenario block. Regex check:
100% match `^D-\d{6}$`. Token scan over `device_id`, `payer_id`, `merchant_name`, `merchant_id`
for NEW / LEGIT / fraud / stolen / swap / phish / burst / collusion / takeover / sim: 0 hits.

### Finding 6 — velocity features: the window was 1000 hours, not 1 hour

**Root cause (corrected):** `window = 3600 * 10**9` assumed nanosecond ticks, but pandas 3.1.2
stores `event_ts` as `datetime64[us]`. The constant was therefore 3.6e12 microseconds =
3,600,000 seconds = **1000 hours = 41.667 days**. The `searchsorted` sides were already right
(`side="right"` for the end, `side="left"` for `ts - window`), so the columns were backward-only,
closed `[t − window, t]` windows of the wrong width. The earlier "~42-day window" observation was
**correct**; my first repair concluded it was false because my verification used the same
`3600 * 10**9` tick constant and reproduced the bug. The columns were also computed before the
400k cap, which is a second, independent defect.

**Before (pre-fix shipped table, unit-safe recomputation):**

| Column                                       | Match at true 1h | Match at 1000h |
| -------------------------------------------- | ---------------- | -------------- |
| `payer_txn_count_1h` / `payer_amount_sum_1h` | 36.82%           | 98.58%         |
| `device_txn_count_1h`                        | 41.48%           | 98.72%         |
| `merchant_txn_count_1h`                      | 10.25%           | 96.50%         |

(The 1000-hour residual is the pre-cap computation: the stored windows saw rows that the cap
later dropped.)

**Fix:** `window = np.timedelta64(1, "h")` and `ts - window` on the `datetime64` array itself, so
numpy converts units correctly (`:724`, `:733-734`). The cap runs first (`cap_to_size`,
`:660-677`, called at `:813`), then the windows are computed on the final sorted stream
(`add_velocity_features`, `:709-739`, called at `:817`).

**After (final shipped table, independent two-pointer recomputation):**

| Column                  | Match at true 1h              | Match at 1000h                    |
| ----------------------- | ----------------------------- | --------------------------------- |
| `payer_txn_count_1h`    | **100.0000%** (max 10 = 10)   | 37.221% (1000h max 16)            |
| `payer_amount_sum_1h`   | **100.0000%** (max diff 0.00) | 37.221% (max diff 592,723.68 DZD) |
| `device_txn_count_1h`   | **100.0000%** (max 9 = 9)     | 41.8265% (1000h max 12)           |
| `merchant_txn_count_1h` | **100.0000%** (max 10 = 10)   | 10.381% (1000h max 18)            |

The 1000-hour recomputation deliberately does **not** match, which proves the check distinguishes
the two windows (the old verifier could not).

**Tie-break:** the window is `[t − 1h, t]`, closed on both ends. Rows sharing an `event_ts` are
simultaneous, so they are all inside each other's window; the value is tie-agnostic even though
display order is fixed by a stable `event_ts` sort. In the final table 4,485 rows have a timestamp
already used by an earlier row (8,927 rows belong to duplicated-timestamp groups).

### Finding 7 — wilaya spelling mismatch

**Before:** 19 Bank of Algeria spellings were absent from the ONS table (Aïn-Defla,
Aïn-Témouchent, Bordj-Badji-Mokhtar, Bordj-Bou-Arreridj, Boumerdès, Béchar, Béjaïa, Béni Abbès,
El M'ghaïr, El-Bayadh, El-Ménéa, El-Oued, El-Taref, M'Sila, Naâma, Oum-El-Bouaghi,
Sidi-Bel-Abbès, Souk-Ahras, Tizi-Ouzou); 91,686 rows (22.9%) used them. `geo_mismatch` was 99.88%
for those rows vs 95.91% for matched spellings — a string artifact.

**After:** an explicit 58-entry mapping `WILAYA_BOA_TO_ONS` (`:195-255`) maps every BoA spelling to
its exact ONS spelling; `load_branches_wilaya` raises if any name is unmapped (`:257-268`) and
`main` raises if the BoA and ONS vocabularies differ (`:796-798`). 58/58 matched, 0 unmatched
names. `geo_mismatch` is now 96.31% overall (a real geographic signal: IP is the home wilaya 90%
of the time, merchant wilaya is drawn independently).

Two wilayas had **0 BoA branches in 2023** (`Ouled Djellal`, `El Megaier`). This is kept honestly:
they can never be a payer home (56 distinct home wilayas) but they do appear as merchant wilayas
(58). The data card should explain this.

### Finding 8 — failed_pins_1h was a perfect scenario proxy

**Before:** `> 0` on exactly 186 rows, all `sim_swap` fraud, never on a legitimate row.

**After:** every row gets a realistic background draw (`:502-504`: 0 with 94%, 1 with 4%, 2 with
1.5%, 3 with 0.5%), SIM-swap rows are raised to 2–5 (`:560`) and 30% of stolen-device rows get
1–3 (`:561-562`). Measured: 24,456 rows with `failed_pins_1h > 0` — 480 fraud, 23,976 legitimate;
`sim_swap` is still always > 0 (158/158, it is the attack's defining behaviour) but the column is
no longer a label marker, and it fires for every other scenario as well.

### Finding 9 — device_is_new precision

**Before:** 5,050 rows, 2,287 fraud, precision 45.29%.

**After:** 4,874 rows, 2,455 fraud, precision 50.37%, recall 66.62%. The legitimate new-device
shopping activity is now 1,699 rows over 240 devices (finding 4), comparable to the 1,651 fraud
burst rows over 236 devices. `device_is_new` remains a **scenario-generated** signal
(attack scenarios deliberately use new devices) and is documented as such; the legitimate bursts
exist so a model cannot rely on it alone.

---

## 2. Code nits fixed

- Removed dead `num_re = str.isdigit` (old line 212).
- Removed unused `days` in `sample_timestamps` (old line 348); the function is now `:428-441`.
- Split boundaries are derived from `PERIOD_START` + `TRAIN_MONTHS` / `VAL_MONTHS` instead of
  hard-coded dates (`assign_split`, `:741-747`). Boundaries unchanged: train Jan–May, val Jun–Jul,
  test Aug–Oct.
- `cap_to_size` (`:660-677`) now guards the N_TX overflow: if fraud + hard rows exceed 400,000 it
  preserves every hard case, keeps a deterministic sample of the remaining fraud rows, and raises
  if hard cases alone exceed the budget. The old code silently produced more than 400,000 rows.

---

## 3. What could not be fixed, and why

- **`device_is_new` is still scenario-generated** (50.4% precision). In a simulation where attacks
  intentionally use new devices, device age is an attack-behaviour feature by construction. The
  legitimate burst class now has comparable size, but the column cannot become label-free.
  It is documented, not hidden.
- **`failed_pins_1h` is still deterministic for SIM-swap** (all 158 rows > 0 by design) and remains
  an attack-behaviour signal. It is no longer exclusive; making it noisy for SIM-swap too would
  simply weaken a plausible attack pattern.
- **`geo_mismatch` remains high (96.3%)** because merchant location is independent of payer/IP in
  this simulation. That is a modelling property, not a spelling artifact any more.
- **Two wilayas cannot be payer homes** (`Ouled Djellal`, `El Megaier`, 0 BoA branches in 2023).
  This is a real fact of the source data and is left as is.
- **Channel share for internet** is 17.78% vs the official 17.60% because phishing rows are moved
  to the internet channel (a documented scenario behaviour); the other shares are within 0.1 pp.
- **Bursts can straddle a split boundary** (a companion can land a few minutes after midnight on
  1 June / 1 August). The split is strictly temporal by `event_ts`, so this is not leakage, but a
  model trained up to the boundary could see a burst's tail in the next split.
- **Amount calibration is applied post hoc on the final table** (`calibrate_amounts`,
  `:692-707`): a per-channel factor matches the GIE 2025 mean exactly; the lognormal shape and
  sigma are unchanged. This was chosen over tuning sigma because the fraud/burst oversampling and
  the cap shift channel means in a way that depends on the whole pipeline.

---

## 4. Final integrity gates (shipped table)

- 400,000 rows × 33 columns, 0 NaNs, `txn_id` unique, period 2026-01-01 00:05:44 → 2026-10-31 23:59:59.
- Amounts positive, range [50.00, 720,768.80] DZD (inside [50, 1,000,000]).
- `device_age_days >= 0` for every row (min 0.0, one row), 0 negative rows, and `device_is_new == (device_age_days < 7)` exactly.
- Strict temporal split, no overlap:
  - train 180,991 rows / 1,596 fraud (Jan 1 – May 31)
  - val 80,168 / 762 (Jun 1 – Jul 31)
  - test 138,841 / 1,327 (Aug 1 – Oct 31)
  - total 3,685 fraud rows (0.9213%).
- 100%: `hour_of_day == event_ts.hour`; `is_night == hour in 22–05`; `ip_mismatch == (ip_wilaya != payer_home_wilaya)`; `geo_mismatch == (ip_wilaya != merchant_wilaya)`.
- Merchant identity: 0 violations (sector, label, SCF account, name, wilaya stable per `merchant_id`); payer home wilaya stable per payer; device OS stable per device.
- Device IDs: 64,837 opaque `D-######`, 0 scenario tokens anywhere in identifiers.
- Hard cases: 3,350 rows (1,651 fraud + 1,699 legit), 100% satisfy their stated conditions, burst sizes 5–9 for both classes.
- Velocity: independent unit-safe recomputation matches the shipped `*_1h` columns 100.0000% (counts and payer amount sums) at 1 hour, and matches only 10.4–41.8% at 1000 hours.
- Two consecutive builds: identical SHA-256 for all three outputs.
- Month shares vs GIE TPE 2026 weights: max deviation 0.088 pp.

## 5. Calibration before/after

| Channel  | Official 2025 avg | Before mean (rel.) | After mean (rel.) | Official share | Before share | After share |
| -------- | ----------------- | ------------------ | ----------------- | -------------- | ------------ | ----------- |
| TPE      | 8,870.89          | 8,852.23 (−0.21%)  | 8,870.89 (0.00%)  | 6.55%          | 6.50%        | 6.50%       |
| Internet | 5,348.44          | 5,436.32 (+1.64%)  | 5,348.44 (0.00%)  | 17.60%         | 17.76%       | 17.78%      |
| Mobile   | 825.79            | 836.44 (+1.29%)    | 825.79 (0.00%)    | 45.02%         | 45.03%       | 45.01%      |
| P2P      | 13,623.31         | 13,606.09 (−0.13%) | 13,623.31 (0.00%) | 30.83%         | 30.71%       | 30.71%      |

## 6. Reproduce

```powershell
cd tooling/data_collecting
python build_algeria_dataset.py
```

Runtime ~90 s on this machine. The build is deterministic: two runs produced byte-identical
parquet and JSON outputs.
