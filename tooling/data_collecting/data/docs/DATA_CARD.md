# Data Card — Algerian QR Payment Fraud Dataset

**Task:** C1 — Instant QR Payment Fraud Detection (approve / review / block, 3-class decision via two thresholds).
**Purpose of this package:** training-ready data for a supervised model (neural network or decision tree). No model is trained here.
**Build script:** [`build_algeria_dataset.py`](../build_algeria_dataset.py) · **Seed:** 42 · **Built:** 2026-12-14 · **Version:** 2 (see §10)

---

## 1. The honest headline

No Algerian source publishes labelled, transaction-level QR payment data. The five sources you allowed
(GIE Monétique, Bank of Algeria, ONS, ONCA, Darja corpus) publish **aggregates, reference documents and language
data only**. This package therefore has two layers:

| Layer                   | Status                                           | Files                                        |
| ----------------------- | ------------------------------------------------ | -------------------------------------------- |
| Algerian reference data | **REAL**, extracted from the allowed sources     | `data/reference/*`                           |
| QR transaction table    | **SIMULATED**, calibrated on the real aggregates | `data/processed/qr_payments_algeria.parquet` |

Every simulated transaction carries `is_simulated = 1` and `label_source = "simulated_scenario"`.
Nothing in the transaction table is a real person, merchant or payment.

**Shipped headline (measured from the parquet):** 400,000 rows × 33 columns, 2026-01-01 00:05:44 → 2026-10-31 23:59:59,
**3,685 fraud rows (0.9213%)**, 20,000 merchants, 49,978 payers, 64,837 devices.

---

## 2. Source selection

Only the sources you listed (and resources they directly reference) were used. All of these are **Algerian**.

| Source          | URL                                                                | Licence                                           | Extracted                                                                                                                                   | Why chosen                                                                                                                                         |
| --------------- | ------------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| GIE Monétique   | https://giemonetique.dz/qui-sommes-nous/chiffres                   | none stated                                       | Annual volume/value/avg per channel; ATM/TPE/internet 2016–2025, mobile and P2P 2023–2025; monthly TPE 2026; card/ATM/TPE/web-merchant park | The only official Algerian payment-activity aggregates → amount calibration                                                                        |
| Bank of Algeria | https://www.bank-of-algeria.dz/statistiques/                       | official public statistics                        | Daily USD/DZD 2000–2026; bank branches per wilaya 2009–2023                                                                                 | Official DZD rates + real geographic activity weights                                                                                              |
| ONS             | https://www.ons.dz/                                                | none stated                                       | Economic agents by wilaya × NAA section, 31/12/2023 (2,451,550 agents)                                                                      | Real merchant-sector and wilaya distribution                                                                                                       |
| ONCA            | https://onca.dz/plan-comptable                                     | informational, no open licence                    | SCF account mapping for merchant revenue (700 / 70)                                                                                         | Locally relevant ledger taxonomy                                                                                                                   |
| Darja corpus    | https://huggingface.co/datasets/touati-kamel/algerian-darja-corpus | CC BY 4.0 as cited at build time — **unverified** | **Not used in the numeric dataset**                                                                                                         | Language reference for a later Darija NLU layer (the dataset card cites 11,151 transcripts, 34.3M words, code-switching, no banking-intent labels) |

**Darja caveat.** The Hugging Face dataset card is the authority for that corpus. During the December 2026 review the
URL returned HTTP 401, so neither the licence nor the transcript/word counts could be re-verified. The figures above
are as cited at build time and should be treated as unverified until the dataset card is readable.

**ONCA caveat.** No local snapshot of the ONCA plan comptable is kept in this package. The NAA → SCF mapping was
verified against the ONCA plan-comptable tool at build time. During the December 2026 review onca.dz was
bot-challenged, so the accounts could not be re-checked; only accounts 700 and 70 are used, and `G` (commerce) is the
only section mapped to 700.

**Deliberately excluded (non-Algerian):** Sparkov, PaySim, the Africa mobile-money signal set and the ULB
credit-card set were downloaded while exploring but **removed** on your instruction. They are not referenced by
any allowed source.

**Raw vs reference files.** `data/raw/` contains only GIE PDFs and the ONS directory PDF
(`data/raw/ons/Prsphys_S2_2023.pdf`). The Bank of Algeria spreadsheets live in `data/reference/`
(`Cotation-DZD-2000-2026-journalier.xlsx`, `Cours-moyens-annuels-1994-2025.xlsx`), next to the extracted CSV/parquet tables.

**Gap this creates:** there are no real fraud labels, no merchant-level ledgers and no device signals in any allowed
source. That gap is filled by the documented simulation in §5.

---

## 3. Real reference tables

| File                               | Content                                                | Key figures                                                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gie_payment_activity.csv`         | Annual volume, value (DZD), average amount per channel | 2025: ATM 235.35M ops / 4,397.2B DZD (avg 18,683.67); TPE 10.09M / 89.54B (8,870.89); internet 27.12M / 145.07B (5,348.44); mobile 69.39M / 57.30B (825.79); P2P 47.52M / 647.43B (13,623.31) |
| `gie_tpe_monthly_2026.csv`         | TPE activity Jan–Oct 2026                              | 1,181,064 → 1,697,389 ops/month; average ticket 8,599.95 (Jan) → 11,734.53 (Oct), peak 12,850.82 (May)                                                                                        |
| `gie_payment_parc_2026.csv`        | Park at 2026-10                                        | 24,077,212 cards (10,520,294 active, 43.76%); 5,000 ATMs; 135,932 TPEs; 1,119 web merchants                                                                                                   |
| `boa_fx_usd_dzd_daily.parquet`     | Official daily quotations                              | 6,988 rows, 2000-01-03 → 2026-11-30                                                                                                                                                           |
| `boa_bank_branches_per_wilaya.csv` | Bank branches per wilaya                               | 58 wilayas × 2009–2023. **2023: 1,649 branches** summed over the 58 wilaya rows (the file's own `Total` row also says 1,649)                                                                  |
| `ons_personnes_physiques_2023.csv` | Economic agents by wilaya × NAA section                | 58 wilayas, 11 sectors + "Autres", total **2,451,550** (matches the PDF total exactly; each row's sectors sum to its total)                                                                   |
| `onca_merchant_category_map.csv`   | NAA section → SCF revenue account                      | `G` (commerce) → **700** Ventes de marchandises; all other sections → **70** Ventes de marchandises/produits/services (only accounts verified in the ONCA tool)                               |

**Bank-branch discrepancy (honest note).** The shipped CSV says 1,649 branches for 2023, and so does its Total row.
The Bank of Algeria website has also displayed **1,614** on a different table. That second figure could not be
re-verified from this package (the site is not captured locally); the shipped CSV is the authority for the payer-home
weights used here. The difference is unexplained and may come from a different perimeter or date.

Two wilayas had **0 BoA branches in 2023** (`Ouled Djellal`, `El M'ghaïr`): they can never be a payer home
(56 distinct home wilayas in the table) but they do appear as merchant wilayas (58).

Raw source files are kept in `data/raw/` and the extracted text of every GIE PDF in `data/processed/gie_extracted/`
for audit.

---

## 4. Where each field requirement comes from

| Problem requirement       | Real anchor                                       | Simulation needed                              |
| ------------------------- | ------------------------------------------------- | ---------------------------------------------- |
| amount in DZD             | GIE average ticket per channel (2025)             | amount dispersion (lognormal σ, an assumption) |
| merchant                  | ONS agent counts by wilaya × sector; ONCA account | individual merchant identities                 |
| payer                     | BoA branches per wilaya                           | payer identities and homes                     |
| time                      | GIE monthly TPE series (Jan–Oct 2026 shape)       | intraday/hour pattern                          |
| device / location signals | wilaya geography (ONS, BoA)                       | device IDs, device age, IP mismatch            |
| fraud label / hard cases  | **none exists**                                   | full scenario simulation                       |

---

## 5. Simulated transaction table

**File:** `data/processed/qr_payments_algeria.parquet` · **400,000 rows** · 2026-01-01 → 2026-10-31 · 33 columns.
`data/processed/hard_cases.parquet` holds the 3,350 hard-case rows (a subset of the main table: same `txn_id`s, same values).

### 5.1 Generator assumptions (all tunable in `build_algeria_dataset.py`)

- **Channel mix** from GIE 2025 payment-channel volumes: mobile 45.02%, P2P 30.83%, internet 17.60%, TPE 6.55%
  (ATM withdrawals are excluded, see §5.2). Realised: mobile 45.02%, P2P 30.71%, internet 17.78%, TPE 6.50%.
  Internet is +0.18 pp because phishing rows are moved to the internet channel.
- **Month weights** from the real GIE TPE monthly volumes (Jan–Oct 2026); maximum realised deviation 0.09 pp.
- **Amounts:** lognormal per channel with the mean fixed to the official 2025 average; σ = 0.90 (TPE), 1.20 (internet),
  0.80 (mobile), 1.00 (P2P); clipped to 50–1,000,000 DZD; then a post-hoc per-channel factor sets the final mean exactly
  (see the circularity note in §5.2). Shipped range 50.00–720,768.80 DZD.
- **Merchants:** 20,000, each drawn from the ONS wilaya × sector joint distribution; revenue account via ONCA.
- **Payers:** 50,000 generated; home wilaya drawn from BoA 2023 branch weights. 49,978 appear in the shipped table.
- **Device/IP/hour:** device age from per-payer registration dates; 8% secondary device; IP = home wilaya 90% of the
  time; hour profile from a fixed weight vector. Measured hour shares: peak 18:00 (7.78%), then 17:00 (7.45%),
  11:00 (7.43%), 12:00 (7.01%), 19:00 (6.97%), 10:00 (6.94%); broad 08:00–20:00 plateau, 14:00–16:00 lower
  (5.66–6.59%), 02:00–04:00 lowest (0.47–0.51%). Night (22:00–05:00) is 8.39% of all rows but **41.17% of fraud rows**
  because night-time scenarios move the timestamp itself.
- **Fraud:** per-channel base rates (TPE 0.15%, internet 0.60%, mobile 0.20%, P2P 0.30%) with six scenarios
  (seed probabilities: `stolen_device` 25%, `sim_swap` 15%, `account_takeover` 20%, `small_burst` 20%,
  `merchant_collusion` 10%, `phishing` 10%). Companions are added for `small_burst` (4–8), `account_takeover`
  (2–4) and `merchant_collusion` (3–5), each +2–55 min and clipped to the period. `small_burst` always uses a brand-new device; the other new-device scenarios do so with 55% probability.
  `phishing` switches the row to internet; `merchant_collusion` rounds amounts to 1,000 DZD.
- **Legitimate hard cases:** 240 new-phone shopping bursts of 5–9 small payments (150–4,000 DZD), labelled
  **legitimate**; one burst per device. The shipped hard rows cover 240 devices and 239 distinct payer IDs (1,699 rows).
- **Velocity features** (`*_1h`) are backward-only, closed windows `[t − 1h, t]` computed on the final sorted stream
  after the 400,000-row cap (unit-safe `datetime64[us]` arithmetic). Verified against an independent two-pointer
  recomputation on the shipped table: 100.0000% match for payer/device/merchant counts and payer amount sums
  (max amount difference 1.2e-10 DZD).
- **Cap:** the final table keeps every fraud and hard-case row, then a deterministic random sample of the rest up to
  400,000 rows.

### 5.2 Calibration check (official vs simulated mean amount)

| Channel  | Official 2025 avg | Simulated mean | Official volume share | Simulated share |
| -------- | ----------------- | -------------- | --------------------- | --------------- |
| TPE      | 8,870.89          | 8,870.89       | 6.55%                 | 6.50%           |
| Internet | 5,348.44          | 5,348.44       | 17.60%                | 17.78%          |
| Mobile   | 825.79            | 825.79         | 45.02%                | 45.01%          |
| P2P      | 13,623.31         | 13,623.31      | 30.83%                | 30.71%          |

**This is not an independent validation.** The amount means are forced to the official averages by a post-hoc
per-channel factor, so the exact match is guaranteed by construction; it only checks that the factor was applied
correctly. `calibrate_amounts` computes one global per-channel factor over the whole period (transductive: it uses
the full shipped table, though no labels), so the calibrated means are a property of this file, not an out-of-sample
estimate. The dispersion (lognormal σ) is an unverified assumption. The channel shares are informative (they come
from the sampling mix), and the small deviations are explained by scenario channel moves.

**ATM is excluded from this table.** In 2025, ATM cash withdrawals were **60.43% of GIE volume** (235.35M of 389.48M
operations) and 82.40% of value, but they are withdrawals, not QR payments. The four shares above are shares of the
payment channels only (TPE + internet + mobile + P2P). Whenever the card quotes a "GIE volume share", it means that
payment-only denominator unless ATM is named.

### 5.3 Class balance and splits

- **3,685 fraud rows (0.9213%)** out of 400,000. This is deliberately oversampled **3.09×** relative to the
  generator's assumed real prevalence p_real = 0.0029794950843778445 (0.29795%, derived in §7.2); reweight or
  subsample for a realistic base rate.
- **Temporal split (no future leakage, no exact timestamp shared across splits):**

| Split     | Period                  | Rows        | Fraud     | Fraud rate  |
| --------- | ----------------------- | ----------- | --------- | ----------- |
| train     | 2026-01-01 → 2026-05-31 | 180,991     | 1,596     | 0.8818%     |
| val       | 2026-06-01 → 2026-07-31 | 80,168      | 762       | 0.9505%     |
| test      | 2026-08-01 → 2026-10-31 | 138,841     | 1,327     | 0.9558%     |
| **total** | 2026-01-01 → 2026-10-31 | **400,000** | **3,685** | **0.9213%** |

- **Hard cases:** 3,350 rows = 1,651 fraud + 1,699 legitimate. They span every split (train 1,580 · val 729 · test 1,041).
- **Fraud scenario rows** (row counts are not seed counts; companions inflate them):

| Scenario             | Fraud rows | Share of fraud rows | Test rows | Independent events (see §7) |
| -------------------- | ---------- | ------------------- | --------- | --------------------------- |
| `small_burst`        | 1,651      | 44.8%               | 555       | 236                         |
| `account_takeover`   | 873        | 23.7%               | 342       | 220                         |
| `merchant_collusion` | 586        | 15.9%               | 234       | 117                         |
| `stolen_device`      | 294        | 8.0%                | 100       | 294                         |
| `sim_swap`           | 158        | 4.3%                | 51        | 158                         |
| `phishing`           | 123        | 3.3%                | 45        | 123                         |

- **Fraud rate by channel** (realised, after companions): internet 1.94%, P2P 0.85%, mobile 0.63%, TPE 0.44%.

### 5.4 Column dictionary

| Column                                                                                      | Type      | Origin                     | Notes                                                                                                                                   |
| ------------------------------------------------------------------------------------------- | --------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `txn_id`                                                                                    | str       | simulated                  | unique (`TX-00000000` …)                                                                                                                |
| `source`                                                                                    | str       | —                          | constant `gie_calibrated_simulation`                                                                                                    |
| `is_simulated`                                                                              | int       | —                          | always 1                                                                                                                                |
| `event_ts`                                                                                  | datetime  | simulated                  | timestamp; month weights from GIE TPE 2026                                                                                              |
| `channel`                                                                                   | str       | GIE mix                    | tpe / internet / mobile / p2p                                                                                                           |
| `amount_dzd`                                                                                | float     | calibrated                 | lognormal then per-channel mean calibration                                                                                             |
| `merchant_id`, `merchant_name`                                                              | str       | ONS × ONCA                 | 20,000 merchants; identity stable per ID                                                                                                |
| `merchant_sector_naa`, `merchant_sector_label`                                              | str       | ONS                        | 11 NAA sections                                                                                                                         |
| `merchant_wilaya`                                                                           | str       | ONS                        | 58 wilayas                                                                                                                              |
| `scf_revenue_account`                                                                       | str       | ONCA                       | 700 or 70                                                                                                                               |
| `payer_id`, `payer_home_wilaya`                                                             | str       | BoA branches               | 49,978 payers in the table (50,000 generated); 56 home wilayas                                                                          |
| `ip_wilaya`                                                                                 | str       | simulated                  | home wilaya 90% of the time, else another wilaya                                                                                        |
| `ip_mismatch`                                                                               | int8      | derived                    | `ip_wilaya != payer_home_wilaya`; 9.99% of rows                                                                                         |
| `geo_mismatch`                                                                              | int8      | derived                    | `ip_wilaya != merchant_wilaya`; 96.31% of rows                                                                                          |
| `device_id`                                                                                 | str       | simulated                  | opaque `D-######` (64,837 devices); no scenario tokens                                                                                  |
| `device_os`                                                                                 | str       | simulated                  | android / ios / feature_phone; stable per device                                                                                        |
| `device_age_days`                                                                           | float     | simulated                  | days since registration at the event time; non-negative (min 0.0)                                                                       |
| `device_is_new`                                                                             | int8      | simulated                  | exactly `device_age_days < 7`; 4,874 rows, scenario-generated signal (see §6)                                                           |
| `hour_of_day`                                                                               | int8      | derived                    | always `event_ts.hour`                                                                                                                  |
| `is_night`                                                                                  | int8      | derived                    | hour in 22–05                                                                                                                           |
| `failed_pins_1h`                                                                            | int       | simulated                  | background draw (94% zero) plus scenario raises; 24,456 rows > 0                                                                        |
| `payer_txn_count_1h`, `payer_amount_sum_1h`, `device_txn_count_1h`, `merchant_txn_count_1h` | int/float | derived                    | backward-only closed 1-hour windows `[t − 1h, t]` on the final stream; equal timestamps are simultaneous (8,927 rows share a timestamp) |
| `is_fraud`                                                                                  | int       | **simulated target**       | 1 for injected scenarios                                                                                                                |
| `fraud_scenario`                                                                            | str       | **label-derived metadata** | `none` for legitimate rows                                                                                                              |
| `label_source`                                                                              | str       | **label-derived metadata** | constant `simulated_scenario`                                                                                                           |
| `hard_case`                                                                                 | str       | **label-derived metadata** | `fraud_small_burst_new_device` / `legit_small_burst_new_device` / `none`                                                                |
| `split`                                                                                     | str       | derived                    | train / val / test by `event_ts`                                                                                                        |

---

## 6. Limitations and leakage warnings

1. **Never use `fraud_scenario`, `hard_case` or `label_source` as features.** All three are derived from the label
   (`fraud_scenario = none` implies legitimate; `label_source` is constant). Drop them before training, and drop any
   column you derive from them.
2. **`hard_cases.parquet` spans all three splits.** It is a filtered view of the main table (train 1,580 · val 729 ·
   test 1,041), not a held-out set. Evaluating on it while training on the main table evaluates on training rows.
   Use it only as a diagnostic slice, or train without those rows.
3. The transaction table is a **calibrated simulation, not observed Algerian payments**. Market statistics are real;
   the rows are not.
4. Fraud prevalence, scenario mix, device behaviour and amount dispersion are **assumptions**, not measurements.
   The DZD means, the channel mix and the month weights are the only calibrated quantities, and the means are
   calibrated by construction.
5. `device_is_new` is generated by the scenario process; models will learn it. It fires on 4,874 rows with 50.37%
   precision (2,455 fraud, 2,419 legitimate; recall 66.62%). The legitimate-burst rows exist to penalise over-reliance,
   but the signal remains scenario-generated. At p_real = 0.29795% its precision would be ~24.60%. The four `*_1h`
   velocity columns are scenario-generated too: burst companions arrive within 55 minutes, so a single 1-hour count
   already reaches AUC ≈ 0.84 (§7 item 6).
6. `failed_pins_1h` is no longer a label marker (24,456 rows > 0, of which only 480 are fraud), but every `sim_swap`
   row still has > 0 failed PINs (158/158, min 2) because that is the attack's defining behaviour.
7. No Darja text is present. The Darja corpus is intentionally reserved for a later language layer.
8. GIE/ONS publish no reuse licence; treat the reference tables as research use and verify terms before redistribution.
9. If you obtain real merchant/QR data, replace the simulated layer and keep the reference tables as context.

---

## 7. Evaluation pitfalls (read before reporting metrics)

1. **Burst inflation: rows are not independent samples.** Companion rows are copies of a seed attack, so row-level
   metrics over-weight a handful of attacks. With a documented grouping — same `fraud_scenario` + `payer_id` +
   `device_id`, consecutive timestamps ≤ 2 h apart (2 h exceeds the 55-minute maximum companion offset) — the
   **3,685 fraud rows collapse to 1,148 events** (3.21 rows per event). Per scenario: `small_burst` 1,651 rows → 236;
   `account_takeover` 873 → 220; `merchant_collusion` 586 → 117; `stolen_device` 294 → 294; `sim_swap` 158 → 158;
   `phishing` 123 → 123. The 1,699 legitimate hard rows are 240 events. This grouping can merge two distinct seeds
   that hit the same payer/device within 2 h, so 1,148 is a conservative (low) event count. **Report event-level
   recall/precision alongside row-level metrics**, and bootstrap by event, not by row, for confidence intervals.
2. **Oversampled prevalence.** The table has p_sim = 3,685/400,000 = **0.0092125** fraud. The generator has no
   single prevalence constant; it applies per-channel rates `FRAUD_RATE = {"tpe": 0.0015, "internet": 0.0060,
   "mobile": 0.0020, "p2p": 0.0030}` to the channel mix implied by `CHANNEL_CFG` volumes (10,093,847 / 27,123,648 /
   69,390,626 / 47,523,335). The implied real prevalence is
   `p_real = Σ_ch p_ch · FRAUD_RATE[ch] = 0.0029794950843778445` (0.2979495%). This is an assumption, not an
   Algerian measurement. Reweight each positive row by `w_pos = p_real / p_sim = 0.32341873371808355` and each
   negative row by `w_neg = (1 − p_real) / (1 − p_sim) = 1.0062909603881984` (normalised: `w_pos =
   0.2432250702176449`, `w_neg = 0.756774929782355`; the sample is 3.09197× the assumed real prevalence). A precision
   measured at the sample rate becomes `P_real = P·w_pos / (P·w_pos + (1 − P)·w_neg)`; e.g. `device_is_new`
   P = 2,455/4,874 = 0.5036931 → **24.60%**. Do not reweight _before_ training unless you also re-tune thresholds.
3. **Small per-scenario test counts.** The test split has 555 `small_burst`, 342 `account_takeover`, 234
   `merchant_collusion`, 100 `stolen_device`, **51 `sim_swap`** and 45 `phishing` fraud rows. Per-scenario metrics
   on the last three are noisy. `sim_swap` is still perfectly separable by `failed_pins_1h > 0` (51/51 in test), so a
   model can score 100% on that scenario with one rule; do not read it as general fraud detection.
4. **Entity overlap across splits.** The split is temporal, so no exact timestamp is shared, but the same entities
   appear on both sides:

   | Entity   | Unique | In test | Also in train | % of test entities | % of test rows |
   | -------- | ------ | ------- | ------------- | ------------------ | -------------- |
   | payer    | 49,978 | 46,641  | 45,334        | 97.2%              | 97.16%         |
   | device   | 64,837 | 54,864  | 45,216        | 82.41%             | 89.85%         |
   | merchant | 20,000 | 19,982  | 19,979        | 99.98%             | 99.99%         |

   This is entity leakage, not row leakage. For an honest generalisation estimate, group by payer or device
   (GroupKFold-style), or report both temporal and grouped results.

5. **Timestamp ties.** 4,442 timestamps are shared by 8,927 rows (4,485 rows beyond the first, max 3 rows per
   timestamp). Rows with the same timestamp are simultaneous and all fall inside each other's `[t − 1h, t]` windows.
   (The 4,633 figure quoted in review is the pre-fix count: the read-only backup has 9,213 tied rows / 4,633 extra rows /
   max group 4. On the shipped table the counts above were re-measured.)
6. **`device_is_new` and the `*_1h` velocity columns are strong scenario-generated signals.** `device_is_new` has
   50.37% precision at 0.92% prevalence; the four correctly-computed 1-hour velocity columns each reach
   single-feature AUC ≈ 0.84 because burst companions are ≤ 55 min apart. Ablate them one at a time and report
   metrics with and without each; a model that relies on them will not transfer to real traffic.
7. **Hard-case rows are in every split** (§6 item 2) and **bursts can straddle a split boundary** (a companion may land
   a few minutes after midnight on 1 June / 1 August). The split is strictly temporal by `event_ts`, so this is not
   leakage, but a model trained up to the boundary can see a burst's tail in the next split.
8. **Calibration is circular and transductive** (§5.2): the mean match is forced by a global per-channel factor
   computed over the whole shipped period, so it is not evidence about the amount distribution or an out-of-sample
   property.

---

## 8. Reproduce

The package root pins the exact environment in `requirements.txt` (Python 3.13; numpy 2.5.5, pandas 3.1.2,
pyarrow 26.0.1, pdfplumber 0.11.11, lxml 6.1.3, beautifulsoup4 4.14.3, openpyxl 3.1.5):

```powershell
cd tooling/data_collecting
python -m pip install -r requirements.txt
python build_algeria_dataset.py
```

The build is deterministic (seed 42): two consecutive runs produce byte-identical parquet and JSON outputs
(SHA-256 recorded in `REBUILD_NOTES.md`). Helpers used during exploration live in `scripts/` (`fetch_gie.py`,
`parse_gie.py`, `parse_wilaya.py`, …).

---

## 9. Suggested next data steps

- Add the ONS CPI monthly series to deflate amounts (real value) and expose inflation as context.
- Use the Darja corpus to build a Darija merchant-name / query text layer for the NLU side.
- Implement the analyst queue and decision log defined in [`ANALYST_QUEUE.md`](ANALYST_QUEUE.md) (required by C1).
- When real QR data exists, re-calibrate σ and fraud rates on it and keep this package as the cold-start dataset.

---

## 10. Changelog

### v2 — 2026-12-14 (this version)

Documentation repaired after six independent reviews, then re-measured after a second review round and a second
rebuild. Per-finding before/after numbers and hashes are in [`REBUILD_NOTES.md`](REBUILD_NOTES.md).

**Second rebuild (same day):**

- Fixed the `*_1h` velocity unit bug: `3600 * 10**9` assumed nanosecond ticks, but `event_ts` is `datetime64[us]`,
  so the windows were 1000 hours (~41.7 days). They are now true backward-only closed `[t − 1h, t]` windows computed
  on the final capped stream; independently re-verified here at 100.0000% for payer/device/merchant counts and payer
  amount sums.
- Eliminated the 105 negative `device_age_days` rows introduced by the first rebuild (0 now, min 0.0);
  `device_is_new == (device_age_days < 7)` holds for all 400,000 rows.
- Every number in this card was re-measured from the final parquet: 400,000 rows, **3,685 fraud (0.9213%)**, splits
  180,991 / 80,168 / 138,841, hard cases 3,350 (1,651 fraud + 1,699 legit), 49,978 payers, 64,837 devices,
  `device_is_new` 4,874 rows at 50.37% precision.

**Documentation fixes (first review round):**

- Bank branches corrected to the shipped 1,649 for 2023; the 1,614 figure shown on another BoA table remains
  **unverified** in this package.
- §2 no longer claims Bank of Algeria files are in `data/raw/`; they are in `data/reference/`.
- GIE coverage made explicit (mobile/P2P start 2023) and ATM's 60.43% volume share stated; the share table is now
  explicitly payment-only.
- §5.2 now says the amount calibration is circular and transductive, and that σ is unverified.
- Hour-profile claim replaced by measured shares (peak 18:00, not the previously claimed 10–12, 14–17 and 19–21).
- Darja licence/counts marked unverified (HTTP 401); ONCA page access caveat added.
- §6 warns about `fraud_scenario`/`hard_case`/`label_source` and about `hard_cases.parquet` spanning splits.
- New §7 "Evaluation pitfalls": burst inflation (1,148 events), prevalence reweighting
  (p_real = 0.0029794950843778445, w_pos = 0.32341873371808355), small per-scenario test counts, entity overlap,
  timestamp ties, `device_is_new`.
- New [`ANALYST_QUEUE.md`](ANALYST_QUEUE.md) defining the disposition/decision-log schema C1 must implement.
- Column dictionary updated (49,978 payers, derived-column semantics, opaque device IDs); §8 uses `requirements.txt`.
