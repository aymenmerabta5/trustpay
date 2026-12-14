"""Build the Algerian QR-payment fraud dataset.

Real data (extracted from the allowed Algerian sources)
-------------------------------------------------------
- GIE Monétique PDFs  -> payment volumes/values per channel, monthly TPE series,
  card/ATM/TPE/web-merchant parks
- Bank of Algeria     -> official daily USD/DZD quotations, bank branches per wilaya
- ONS                 -> economic agents by wilaya x activity sector (2023)
- ONCA                -> SCF chart-of-accounts mapping for merchant revenue

Simulated layer
---------------
No Algerian source publishes transaction-level or fraud-labelled data. The
transaction table is therefore simulated, calibrated on the real aggregates
above; every row carries is_simulated=1 and label_source='simulated_scenario'.
Fraud prevalence and scenario mix are documented assumptions.

Run:  python build_algeria_dataset.py
"""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd
import pdfplumber

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "data" / "raw"
REF = ROOT / "data" / "reference"
OUT = ROOT / "data" / "processed"
DOC = ROOT / "data" / "docs"

RNG_SEED = 42
N_TX = 400_000
PERIOD_START = pd.Timestamp("2026-01-01")
PERIOD_MONTHS = 10  # Jan-Oct 2026, the window covered by GIE monthly data
PERIOD_END = PERIOD_START + pd.DateOffset(months=PERIOD_MONTHS) - pd.Timedelta(seconds=1)
TRAIN_MONTHS = 5  # train Jan-May, val Jun-Jul, test Aug-Oct
VAL_MONTHS = 2
NIGHT_HOURS = (22, 23, 0, 1, 2, 3, 4, 5)

# ---------------------------------------------------------------------------
# REAL TABLE 1: GIE Monétique annual activity (volume, value DZD, avg DZD)
# Transcribed from data/raw/gie/*_AN.pdf (page 2 tables). See DATA_CARD.
# ---------------------------------------------------------------------------
GIE_ANNUAL = {
    # channel: (pdf, [(year, volume, value_dzd, avg_dzd), ...])
    "atm_withdrawal": ("ACTIVITÉ_RETRAIT_SUR_ATM_AN.pdf", [
        (2016, 6_868_031, 98_822_524_500.00, 14_388.77),
        (2017, 8_310_170, 126_398_291_000.00, 15_210.07),
        (2018, 8_833_913, 136_233_452_000.00, 15_421.64),
        (2019, 9_929_652, 164_116_233_000.00, 16_527.89),
        (2020, 58_428_933, 1_073_004_953_000.00, 18_364.27),
        (2021, 87_722_789, 1_728_937_064_000.00, 19_709.10),
        (2022, 128_035_361, 2_182_896_695_000.00, 17_049.17),
        (2023, 174_415_895, 3_262_245_367_500.00, 18_703.83),
        (2024, 197_323_075, 3_691_600_492_000.00, 18_708.41),
        (2025, 235_351_347, 4_397_227_505_000.00, 18_683.67),
    ]),
    "tpe_payment": ("ACTIVITÉ_PAIEMENT_SUR_TPE_AN.pdf", [
        (2016, 65_501, 444_508_902.40, 6_786.29),
        (2017, 122_694, 861_775_368.90, 7_023.78),
        (2018, 190_898, 1_335_334_130.76, 6_995.01),
        (2019, 274_624, 1_916_994_721.11, 6_980.43),
        (2020, 711_777, 4_733_820_043.01, 6_650.71),
        (2021, 2_150_529, 15_113_249_499.92, 7_027.69),
        (2022, 2_712_848, 19_343_056_538.17, 7_130.17),
        (2023, 3_997_165, 31_518_739_249.37, 7_885.27),
        (2024, 5_579_708, 44_563_958_073.88, 7_986.79),
        (2025, 10_093_847, 89_541_399_887.65, 8_870.89),
    ]),
    "internet_payment": ("ACTIVITÉ_PAIEMENT_SUR_INTERNET_AN.pdf", [
        (2016, 7_366, 15_009_842.02, 2_037.72),
        (2017, 107_844, 267_993_423.40, 2_485.01),
        (2018, 176_982, 332_592_583.28, 1_879.25),
        (2019, 202_480, 503_870_361.61, 2_488.49),
        (2020, 4_593_960, 5_423_727_074.80, 1_180.62),
        (2021, 7_821_346, 11_176_475_535.68, 1_428.97),
        (2022, 9_048_125, 18_151_104_423.96, 2_006.06),
        (2023, 15_351_364, 32_196_672_024.03, 2_097.32),
        (2024, 19_594_482, 51_945_560_351.45, 2_651.03),
        (2025, 27_123_648, 145_069_271_749.30, 5_348.44),
    ]),
    "mobile_payment": ("ACTIVITÉ_PAIEMENT_MOBILE_AN.pdf", [
        (2023, 39_283_478, 27_855_521_037.78, 709.09),
        (2024, 58_465_858, 43_590_424_114.00, 745.57),
        (2025, 69_390_626, 57_302_081_691.09, 825.79),
    ]),
    "mobile_p2p_transfer": ("ACTIVITÉ_PAIEMENT_MOBILE_AN.pdf", [
        (2023, 17_841_108, 241_073_627_614.25, 13_512.26),
        (2024, 36_236_137, 503_679_854_885.90, 13_899.93),
        (2025, 47_523_335, 647_425_029_112.79, 13_623.31),
    ]),
}

# ---------------------------------------------------------------------------
# REAL TABLE 2: GIE Monétique TPE activity, monthly 2026 (Jan-Oct)
# Transcribed from ACTIVITÉ_PAIEMENT_SUR_TPE.pdf pages 3-4.
# ---------------------------------------------------------------------------
GIE_TPE_MONTHLY = [
    ("2026-01", 1_181_064, 10_157_086_650.46, 8_599.95),
    ("2026-02", 1_180_542, 11_574_007_272.08, 9_803.98),
    ("2026-03", 1_244_565, 11_199_937_910.22, 8_999.08),
    ("2026-04", 1_389_248, 14_055_027_103.14, 10_117.00),
    ("2026-05", 1_638_406, 21_054_867_351.48, 12_850.82),
    ("2026-06", 1_420_095, 13_996_816_110.04, 9_856.25),
    ("2026-07", 1_515_898, 15_665_361_908.40, 10_334.05),
    ("2026-08", 1_631_189, 17_168_130_949.64, 10_524.92),
    ("2026-09", 1_742_904, 18_207_716_663.85, 10_446.77),
    ("2026-10", 1_697_389, 19_918_058_725.42, 11_734.53),
]

# ---------------------------------------------------------------------------
# REAL TABLE 3: GIE Monétique park, end October 2026
# Transcribed from MOYENS_DISPOSITIFS_PAIEMENT.pdf pages 3-9.
# ---------------------------------------------------------------------------
GIE_PARC = [
    ("cards_in_circulation", 24_077_212, "cards", "2026-10"),
    ("cards_active", 10_520_294, "cards", "2026-10"),
    ("cards_active_ratio", 0.4376, "ratio", "2026-10"),
    ("cards_active_cib", 749_865, "cards", "2026-10"),
    ("cards_active_edahabia", 9_770_429, "cards", "2026-10"),
    ("cards_edahabia", 19_363_964, "cards", "2026-10"),
    ("cards_cib_particulier", 1_783_433, "cards", "2026-10"),
    ("cards_cib_epargne", 2_588_376, "cards", "2026-10"),
    ("cards_cib_debit_differe", 36_363, "cards", "2026-10"),
    ("cards_cib_affaire", 305_076, "cards", "2026-10"),
    ("atm_in_service", 5_000, "terminals", "2026-10"),
    ("tpe_in_service", 135_932, "terminals", "2026-10"),
    ("web_merchants", 1_119, "merchants", "2026-10"),
]

# ---------------------------------------------------------------------------
# NAA sections (ONS) and their SCF revenue account (ONCA, conservative).
# Only accounts verified in the ONCA plan-comptable tool are used:
#   700 Ventes de marchandises ; 70 Ventes de marchandises/produits/services.
# ---------------------------------------------------------------------------
NAA_SECTIONS = {
    "A": "Agriculture, sylviculture et pêche",
    "C": "Industries manufacturières",
    "F": "Construction",
    "G": "Commerce ; réparation d'automobiles et de motocycles",
    "H": "Transports et entreposage",
    "I": "Hébergement et restauration",
    "J": "Information et communication",
    "M": "Activités spécialisées, scientifiques et techniques",
    "N": "Activités de services administratifs et de soutien",
    "Q": "Santé humaine et action sociale",
    "S": "Autres activités de services",
    "AUTRES": "Secteur non renseigné / < 15 000 agents",
}
# goods retail maps to 700; every other activity conservatively to 70
SCF_REVENUE = {sec: "70" for sec in NAA_SECTIONS}
SCF_REVENUE["G"] = "700"


# ---------------------------------------------------------------------------
# Extraction helpers
# ---------------------------------------------------------------------------
def write_gie_reference() -> None:
    rows = []
    for channel, (pdf, series) in GIE_ANNUAL.items():
        for year, volume, value, avg in series:
            rows.append({"channel": channel, "year": year, "volume": volume,
                         "value_dzd": value, "avg_amount_dzd": avg, "source_pdf": pdf})
    pd.DataFrame(rows).to_csv(REF / "gie_payment_activity.csv", index=False)

    pd.DataFrame(GIE_TPE_MONTHLY, columns=["month", "volume", "value_dzd", "avg_amount_dzd"]) \
        .to_csv(REF / "gie_tpe_monthly_2026.csv", index=False)

    pd.DataFrame(GIE_PARC, columns=["metric", "value", "unit", "as_of"]) \
        .to_csv(REF / "gie_payment_parc_2026.csv", index=False)


def load_fx_usd_dzd() -> pd.DataFrame:
    df = pd.read_excel(REF / "Cotation-DZD-2000-2026-journalier.xlsx", sheet_name="USD - DZD",
                       skiprows=3, header=None, names=["date", "dzd_per_usd"])
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df["dzd_per_usd"] = pd.to_numeric(df["dzd_per_usd"], errors="coerce")
    df = df.dropna().drop_duplicates("date").sort_values("date").reset_index(drop=True)
    df.to_parquet(REF / "boa_fx_usd_dzd_daily.parquet", index=False)
    return df


# The Bank of Algeria table and the ONS table spell the same 58 wilayas
# differently (accents, hyphens, apostrophes, El-/Ain- variants). Every BoA
# spelling is mapped explicitly to the exact ONS spelling so that wilaya
# comparisons are string comparisons on one canonical vocabulary.
# Two wilayas had 0 BoA branches in 2023 (Ouled Djellal, El M'ghaïr/El Megaier):
# they are kept with their real 0 and can therefore never be a payer home.
WILAYA_BOA_TO_ONS = {
    "Adrar": "Adrar",
    "Chlef": "Chlef",
    "Laghouat": "Laghouat",
    "Oum-El-Bouaghi": "Oum El Bouaghi",
    "Batna": "Batna",
    "Béjaïa": "Bejaia",
    "Biskra": "Biskra",
    "Béchar": "Bechar",
    "Blida": "Blida",
    "Bouira": "Bouira",
    "Tamanrasset": "Tamanrasset",
    "Tébessa": "Tébessa",
    "Tlemcen": "Tlemcen",
    "Tiaret": "Tiaret",
    "Tizi-Ouzou": "Tizi Ouzou",
    "Alger": "Alger",
    "Djelfa": "Djelfa",
    "Jijel": "Jijel",
    "Sétif": "Sétif",
    "Saida": "Saida",
    "Skikda": "Skikda",
    "Sidi-Bel-Abbès": "Sidi Bel Abbes",
    "Annaba": "Annaba",
    "Guelma": "Guelma",
    "Constantine": "Constantine",
    "Médéa": "Médéa",
    "Mostaganem": "Mostaganem",
    "M'Sila": "Msila",
    "Mascara": "Mascara",
    "Ouargla": "Ouargla",
    "Oran": "Oran",
    "El-Bayadh": "El Bayadh",
    "Illizi": "Illizi",
    "Bordj-Bou-Arreridj": "Bordj Bou Arreridj",
    "Boumerdès": "Boumerdes",
    "El-Taref": "El Tarf",
    "Tindouf": "Tindouf",
    "Tissemsilt": "Tissemsilt",
    "El-Oued": "El Oued",
    "Khenchela": "Khenchela",
    "Souk-Ahras": "Souk Ahras",
    "Tipaza": "Tipaza",
    "Mila": "Mila",
    "Aïn-Defla": "Ain Defla",
    "Naâma": "Naama",
    "Aïn-Témouchent": "Ain Temouchent",
    "Ghardaia": "Ghardaia",
    "Relizane": "Relizane",
    "Timimoun": "Timimoun",
    "Bordj-Badji-Mokhtar": "Bordj Badji Mokhtar",
    "Béni Abbès": "Beni Abbes",
    "Ouled Djellal": "Ouled Djellal",
    "In Salah": "In Salah",
    "In Guezzam": "In Guezzam",
    "Touggourt": "Touggourt",
    "Djanet": "Djanet",
    "El M'ghaïr": "El Megaier",
    "El-Ménéa": "El Meniaa",
}


def load_branches_wilaya() -> pd.DataFrame:
    df = pd.read_csv(REF / "boa_bank_branches_per_wilaya.csv")
    df = df.rename(columns={"Les Wilayas": "wilaya", "2023": "branches_2023"})
    df = df[df["wilaya"].notna() & (df["wilaya"] != "Total")]
    df["wilaya_boa"] = df["wilaya"].astype(str).str.strip()
    unmapped = sorted(set(df["wilaya_boa"]) - set(WILAYA_BOA_TO_ONS))
    if unmapped:
        raise ValueError(f"unmapped BoA wilaya spellings: {unmapped}")
    df["wilaya"] = df["wilaya_boa"].map(WILAYA_BOA_TO_ONS)
    df["branches_2023"] = pd.to_numeric(df["branches_2023"], errors="coerce")
    return df.dropna(subset=["branches_2023"]).reset_index(drop=True)


def parse_ons_agents() -> pd.DataFrame:
    """Parse ONS page 2 (personnes physiques by wilaya x NAA section, 31/12/2023).

    Numbers are right-aligned and split into 3-digit groups, so tokens of one
    number are merged by their tiny inter-token gap and assigned to a column by
    the right edge of the merged number.
    """
    with pdfplumber.open(RAW / "ons" / "Prsphys_S2_2023.pdf") as doc:
        words = doc.pages[1].extract_words(use_text_flow=False)

    words.sort(key=lambda w: (w["top"], w["x0"]))
    lines = []
    for w in words:
        if lines and abs(w["top"] - lines[-1]["top"]) <= 3:
            lines[-1]["words"].append(w)
        else:
            lines.append({"top": w["top"], "words": [w]})

    def merge(ws):
        merged = []
        for w in sorted(ws, key=lambda w: w["x0"]):
            if merged and w["text"].isdigit() and merged[-1]["text"].isdigit() and w["x0"] - merged[-1]["x1"] <= 2.5:
                prev = merged[-1]
                merged[-1] = {"text": prev["text"] + w["text"], "x0": prev["x0"], "x1": w["x1"]}
            else:
                merged.append(dict(w))
        return merged

    merged_lines = [merge(l["words"]) for l in lines]
    edges = sorted({round(t["x1"]) for line in merged_lines for t in line if t["text"].isdigit()})
    clusters = []
    for e in edges:
        if clusters and e - clusters[-1][-1] <= 3:
            clusters[-1].append(e)
        else:
            clusters.append([e])
    centers = [sum(c) / len(c) for c in clusters]

    rows = []
    for line in merged_lines:
        name_tokens, cells = [], defaultdict(list)
        for t in line:
            if t["text"].isdigit():
                idx = min(range(len(centers)), key=lambda i: abs(centers[i] - t["x1"]))
                cells[idx].append(t["text"])
            else:
                name_tokens.append(t["text"])
        if len(cells) < 12:
            continue
        name = " ".join(name_tokens)
        # trailing percentage is attached to the name ("Adrar 0,63")
        pct = None
        parts = name.rsplit(" ", 1)
        if len(parts) == 2 and "," in parts[1] and parts[1].replace(",", "").isdigit():
            name, pct = parts[0], float(parts[1].replace(",", "."))
        values = [int("".join(cells[i])) for i in sorted(cells)]
        total = values[-1]
        body = values[:-1]
        # 11 NAA sections + "Autres"; the Autres cell can be blank on some rows
        if len(body) == 11:
            body = body + [0]
        if len(body) != 12:
            continue
        rows.append([name] + body + [total, pct])

    section_cols = list(NAA_SECTIONS.keys())
    cols = ["wilaya"] + section_cols + ["total", "pct"]
    df = pd.DataFrame(rows, columns=cols)
    df = df[df["wilaya"].str.len() > 1].reset_index(drop=True)
    # validate: sectors sum to total
    sector_sum = df[section_cols].sum(axis=1)
    bad = (sector_sum != df["total"]).sum()
    print(f"ONS rows parsed: {len(df)} wilayas (Total row skipped), rows where sectors != total: {bad}")
    df.to_csv(REF / "ons_personnes_physiques_2023.csv", index=False)
    return df


def write_onca_reference() -> pd.DataFrame:
    rows = []
    for sec, label in NAA_SECTIONS.items():
        rows.append({
            "naa_section": sec,
            "naa_label_fr": label,
            "scf_revenue_account": SCF_REVENUE[sec],
            "scf_account_label_fr": "Ventes de marchandises" if SCF_REVENUE[sec] == "700" else "Ventes de marchandises/produits/services",
            "note": "Conservative mapping; only accounts verified in the ONCA plan-comptable tool are used.",
        })
    df = pd.DataFrame(rows)
    df.to_csv(REF / "onca_merchant_category_map.csv", index=False)
    return df


# ---------------------------------------------------------------------------
# Synthetic QR transaction generator (calibrated on the real tables)
# ---------------------------------------------------------------------------
CHANNEL_CFG = {
    # channel: (annual volume 2025, real avg amount 2025, amount sigma assumption)
    "tpe": (10_093_847, 8_870.89, 0.90),
    "internet": (27_123_648, 5_348.44, 1.20),
    "mobile": (69_390_626, 825.79, 0.80),
    "p2p": (47_523_335, 13_623.31, 1.00),
}
# Assumed fraud prevalence per channel (deliberately oversampled vs. reality
# so that a supervised model has enough positives; documented assumption).
FRAUD_RATE = {"tpe": 0.0015, "internet": 0.0060, "mobile": 0.0020, "p2p": 0.0030}
SCENARIO_P = {
    "stolen_device": 0.25, "sim_swap": 0.15, "account_takeover": 0.20,
    "small_burst": 0.20, "merchant_collusion": 0.10, "phishing": 0.10,
}
HOUR_WEIGHTS = np.array([0.5, 0.3, 0.2, 0.2, 0.2, 0.3, 0.6, 1.2, 2.0, 2.8, 3.2, 3.4,
                         3.2, 2.8, 2.6, 2.8, 3.0, 3.4, 3.6, 3.2, 2.4, 1.8, 1.2, 0.8])
HOUR_WEIGHTS = HOUR_WEIGHTS / HOUR_WEIGHTS.sum()

# Hard cases are defined by their *conditions*, never by a scenario name:
# 5-9 payments, small amounts, on a device younger than 7 days.
HARD_BURST_MIN, HARD_BURST_MAX = 5, 9
HARD_AMOUNT_MIN, HARD_AMOUNT_MAX = 100.0, 5_000.0
LEGIT_BURST_PAYERS = 240  # comparable to the ~238 expected fraud-burst payers
NEW_DEVICE_SCENARIOS = ("stolen_device", "sim_swap", "account_takeover", "small_burst", "phishing")
NIGHT_SCENARIOS = ("stolen_device", "sim_swap", "account_takeover")


def build_merchants(ons: pd.DataFrame, n: int = 20_000, rng: np.random.Generator | None = None) -> pd.DataFrame:
    rng = rng or np.random.default_rng(RNG_SEED)
    secs = [s for s in NAA_SECTIONS if s != "AUTRES"]
    counts = ons[ons["wilaya"] != "Total"][["wilaya"] + secs].copy()
    flat = counts.set_index("wilaya")[secs].stack().reset_index()
    flat.columns = ["wilaya", "naa_section", "count"]
    flat = flat[flat["count"] > 0]
    weights = flat["count"].to_numpy(dtype=float)
    weights /= weights.sum()
    picks = rng.choice(len(flat), size=n, p=weights)
    out = flat.iloc[picks].reset_index(drop=True)
    out["merchant_id"] = [f"M{i:05d}" for i in range(n)]
    out["merchant_name"] = [
        f"{NAA_SECTIONS[r.naa_section].split(' ;')[0]} - {r.wilaya} #{i:04d}"
        for i, r in enumerate(out.itertuples())
    ]
    out["scf_revenue_account"] = out["naa_section"].map(SCF_REVENUE)
    return out


def build_payers(branches: pd.DataFrame, n: int = 50_000, rng: np.random.Generator | None = None) -> pd.DataFrame:
    rng = rng or np.random.default_rng(RNG_SEED + 1)
    w = branches["branches_2023"].to_numpy(dtype=float)
    w /= w.sum()
    homes = rng.choice(branches["wilaya"].to_numpy(), size=n, p=w)
    out = pd.DataFrame({"payer_id": [f"P{i:05d}" for i in range(n)], "payer_home_wilaya": homes})
    # internal device keys; opaque D-* ids are assigned once on the final table
    out["primary_device"] = ["P" + p + "-0" for p in out["payer_id"]]
    out["secondary_device"] = ["P" + p + "-1" for p in out["payer_id"]]
    out["primary_dev_reg"] = PERIOD_START - pd.to_timedelta(rng.integers(30, 2500, n), unit="D")
    out["primary_dev_os"] = rng.choice(["android", "ios", "feature_phone"], size=n, p=[0.70, 0.15, 0.15])
    out["secondary_dev_reg"] = PERIOD_START + pd.to_timedelta(rng.integers(0, PERIOD_MONTHS * 30, n), unit="D")
    out["secondary_dev_os"] = rng.choice(["android", "ios", "feature_phone"], size=n, p=[0.70, 0.15, 0.15])
    return out


def sample_timestamps(n: int, rng: np.random.Generator) -> pd.Series:
    months = pd.period_range("2026-01", periods=PERIOD_MONTHS, freq="M")
    vols = np.array([v for _, v, _, _ in GIE_TPE_MONTHLY], dtype=float)
    month_w = vols / vols.sum()
    days_in_month = np.array([m.days_in_month for m in months])
    day_weights = np.repeat(month_w / days_in_month, days_in_month)
    all_days = pd.date_range(PERIOD_START, periods=day_weights.size, freq="D")
    chosen_days = rng.choice(all_days.to_numpy(), size=n, p=day_weights / day_weights.sum())
    hours = rng.choice(np.arange(24), size=n, p=HOUR_WEIGHTS)
    minutes = rng.integers(0, 60, n)
    seconds = rng.integers(0, 60, n)
    return pd.Series((pd.to_datetime(chosen_days) + pd.to_timedelta(hours, unit="h")
                      + pd.to_timedelta(minutes, unit="m") + pd.to_timedelta(seconds, unit="s")))


def sample_amounts(channels: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    out = np.empty(len(channels))
    for ch, (_, mean, sigma) in CHANNEL_CFG.items():
        mask = channels == ch
        if not mask.any():
            continue
        mu = np.log(mean) - sigma ** 2 / 2
        vals = rng.lognormal(mu, sigma, mask.sum())
        out[mask] = np.clip(vals, 50, 1_000_000)
    return np.round(out, 2)


def generate_transactions(qr_merchants: pd.DataFrame, payers: pd.DataFrame, rng: np.random.Generator) -> pd.DataFrame:
    n = N_TX
    channels = rng.choice(list(CHANNEL_CFG),
                          size=n,
                          p=np.array([v[0] for v in CHANNEL_CFG.values()], dtype=float)
                          / sum(v[0] for v in CHANNEL_CFG.values()))
    ts = sample_timestamps(n, rng)
    amounts = sample_amounts(channels, rng)

    payer_idx = rng.integers(0, len(payers), n)
    merchant_idx = rng.integers(0, len(qr_merchants), n)
    pay = payers.iloc[payer_idx].reset_index(drop=True)
    mer = qr_merchants.iloc[merchant_idx].reset_index(drop=True)

    # device: primary mostly; secondary if already registered
    use_secondary = rng.random(n) < 0.08
    dev_key = np.where(use_secondary, pay["secondary_device"], pay["primary_device"])
    dev_reg = np.where(use_secondary, pay["secondary_dev_reg"], pay["primary_dev_reg"])
    dev_os = np.where(use_secondary, pay["secondary_dev_os"], pay["primary_dev_os"])
    valid = np.asarray(dev_reg) <= ts.to_numpy()
    dev_key = np.where(valid, dev_key, pay["primary_device"])
    dev_reg = pd.to_datetime(np.where(valid, dev_reg, pay["primary_dev_reg"]))
    dev_os = np.where(valid, dev_os, pay["primary_dev_os"])
    dev_age = (ts - pd.Series(dev_reg, index=ts.index)).dt.total_seconds() / 86400

    # IP wilaya: home with 90%, else a random wilaya (travel / network egress)
    wil = payers["payer_home_wilaya"].to_numpy()
    uniq = pd.unique(wil)
    other = rng.choice(uniq, size=n, p=np.full(len(uniq), 1 / len(uniq)))
    ip_wilaya = np.where(rng.random(n) < 0.90, pay["payer_home_wilaya"], other)

    df = pd.DataFrame({
        "event_ts": ts,
        "channel": channels,
        "amount_dzd": amounts,
        "merchant_id": mer["merchant_id"],
        "merchant_name": mer["merchant_name"],
        "merchant_sector_naa": mer["naa_section"],
        "merchant_sector_label": mer["naa_section"].map(NAA_SECTIONS),
        "merchant_wilaya": mer["wilaya"],
        "scf_revenue_account": mer["scf_revenue_account"],
        "payer_id": pay["payer_id"],
        "payer_home_wilaya": pay["payer_home_wilaya"],
        "ip_wilaya": ip_wilaya,
        "device_id": dev_key,
        "device_os": dev_os,
        "device_age_days": np.round(dev_age, 3),
        # realistic background: ordinary users also mistype a PIN now and then,
        # so failed_pins_1h is not a perfect scenario marker
        "failed_pins_1h": rng.choice([0, 1, 2, 3], size=n, p=[0.94, 0.04, 0.015, 0.005]),
        "burst_id": -1,
        "burst_size": 0,
    })
    df["is_fraud"] = (rng.random(n) < df["channel"].map(FRAUD_RATE)).astype("int8")
    df["fraud_scenario"] = None
    df["hard_case"] = "none"
    return df


def apply_scenarios(df: pd.DataFrame, rng: np.random.Generator) -> pd.DataFrame:
    """Mutate fraud rows toward documented attack patterns and add companions.

    Only *underlying* fields are changed here (event_ts, ip_wilaya, device,
    amount, channel, failed_pins). Derived columns (hour_of_day, is_night,
    ip_mismatch, geo_mismatch) are computed once at the end from the final
    values, see derive_fields().
    """
    df = df.reset_index(drop=True)
    fraud_idx = df.index[df["is_fraud"] == 1].to_numpy()
    scenarios = rng.choice(list(SCENARIO_P), size=len(fraud_idx), p=list(SCENARIO_P.values()))
    df.loc[fraud_idx, "fraud_scenario"] = scenarios
    wilayas = pd.unique(df["payer_home_wilaya"])

    companions = []
    burst_seq = 0
    for i, scen in zip(fraud_idx, scenarios):
        new_device = scen == "small_burst" or (scen in NEW_DEVICE_SCENARIOS and rng.random() < 0.55)
        if new_device:
            df.loc[i, "device_id"] = f"NEW-{i}"
            df.loc[i, "device_age_days"] = round(float(rng.uniform(0, 2)), 3)
            df.loc[i, "device_os"] = rng.choice(["android", "ios", "feature_phone"], p=[0.7, 0.15, 0.15])
        if scen in NIGHT_SCENARIOS:
            # move the underlying timestamp into a night hour first; hour_of_day
            # and is_night are derived from it later, never overwritten
            hour = int(rng.choice([22, 23, 0, 1, 2, 3, 4]))
            old_ts = df.loc[i, "event_ts"]
            old_age = float(df.loc[i, "device_age_days"])
            new_ts = old_ts.normalize() + pd.Timedelta(
                hours=hour, minutes=int(rng.integers(0, 60)), seconds=int(rng.integers(0, 60)))
            new_age = old_age + (new_ts - old_ts).total_seconds() / 86400
            if new_age <= 0:
                # a transaction never happens before its device is registered
                if new_device:
                    # re-date the synthetic attack device relative to the final timestamp
                    new_age = round(float(rng.uniform(0, 2)), 3)
                else:
                    new_ts = old_ts
                    new_age = old_age
            df.loc[i, "event_ts"] = new_ts
            df.loc[i, "device_age_days"] = new_age
            df.loc[i, "amount_dzd"] = round(float(df.loc[i, "amount_dzd"] * rng.uniform(2, 5)), 2)
            if rng.random() < 0.5:
                home = df.loc[i, "payer_home_wilaya"]
                df.loc[i, "ip_wilaya"] = rng.choice(wilayas[wilayas != home])
        if scen == "sim_swap":
            df.loc[i, "failed_pins_1h"] = int(rng.integers(2, 6))
        elif scen == "stolen_device" and rng.random() < 0.30:
            df.loc[i, "failed_pins_1h"] = int(rng.integers(1, 4))
        if scen == "phishing":
            df.loc[i, "channel"] = "internet"
            df.loc[i, "amount_dzd"] = round(float(df.loc[i, "amount_dzd"] * rng.uniform(1, 3)), 2)
        if scen == "merchant_collusion":
            df.loc[i, "amount_dzd"] = round(float(np.ceil(df.loc[i, "amount_dzd"] / 1000) * 1000), 2)

        n_comp = 0
        if scen == "small_burst":
            n_comp = int(rng.integers(4, 9))  # 4..8 companions -> 5..9 payments
            burst_seq += 1
            df.loc[i, "burst_id"] = burst_seq
            df.loc[i, "burst_size"] = n_comp + 1
            df.loc[i, "amount_dzd"] = round(float(rng.uniform(150, 4000)), 2)
        elif scen == "account_takeover":
            n_comp = int(rng.integers(2, 5))
        elif scen == "merchant_collusion":
            n_comp = int(rng.integers(3, 6))
        for _ in range(n_comp):
            comp = df.loc[i].copy()
            comp_ts = min(df.loc[i, "event_ts"]
                          + pd.Timedelta(minutes=int(rng.integers(2, 55))), PERIOD_END)
            comp["event_ts"] = comp_ts
            if scen == "small_burst":
                comp["amount_dzd"] = round(float(rng.uniform(150, 4000)), 2)
            else:
                comp["amount_dzd"] = round(float(df.loc[i, "amount_dzd"] * rng.uniform(0.5, 1.5)), 2)
            comp["is_fraud"] = 1
            comp["fraud_scenario"] = scen
            comp["device_id"] = df.loc[i, "device_id"]
            # device age follows the actual timestamp delta (it can only grow)
            comp["device_age_days"] = df.loc[i, "device_age_days"] + (
                comp_ts - df.loc[i, "event_ts"]).total_seconds() / 86400
            comp["burst_id"] = df.loc[i, "burst_id"]
            comp["burst_size"] = df.loc[i, "burst_size"]
            companions.append(comp)

    if companions:
        df = pd.concat([df, pd.DataFrame(companions)], ignore_index=True)
    df["event_ts"] = pd.to_datetime(df["event_ts"])
    return df.sort_values("event_ts", kind="mergesort").reset_index(drop=True)


def add_legit_hard_cases(df: pd.DataFrame, rng: np.random.Generator, merchants: pd.DataFrame,
                         n_payers: int = LEGIT_BURST_PAYERS) -> pd.DataFrame:
    """Legitimate small-payment shopping bursts on a brand-new device.

    Feature-wise similar to a fraud burst (5-9 small payments on a device
    younger than 7 days) but legitimate. Merchant identity is always copied as
    a whole from the merchant table, never mixed across a merchant_id.
    """
    df = df.reset_index(drop=True)
    legit_idx = df.index[df["is_fraud"] == 0].to_numpy()
    payers = rng.choice(legit_idx, size=n_payers, replace=False)
    rows = []
    for seq, i in enumerate(payers):
        base = df.loc[i]
        start = base["event_ts"]
        n = int(rng.integers(5, 10))  # 5..9 payments
        dev = f"LEGIT-{seq}"
        reg_age = float(rng.uniform(0, 2))  # device age at burst start
        for _ in range(n):
            row = base.copy()
            ts = min(start + pd.Timedelta(minutes=int(rng.integers(1, 90))), PERIOD_END)
            row["event_ts"] = ts
            row["amount_dzd"] = round(float(rng.uniform(150, 4000)), 2)
            row["device_id"] = dev
            # device age follows the actual timestamp delta (it can only grow)
            row["device_age_days"] = reg_age + (ts - start).total_seconds() / 86400
            row["burst_id"] = 10_000 + seq
            row["burst_size"] = n
            mer = merchants.iloc[int(rng.integers(0, len(merchants)))]
            row["merchant_id"] = mer["merchant_id"]
            row["merchant_name"] = mer["merchant_name"]
            row["merchant_sector_naa"] = mer["naa_section"]
            row["merchant_sector_label"] = NAA_SECTIONS[mer["naa_section"]]
            row["merchant_wilaya"] = mer["wilaya"]
            row["scf_revenue_account"] = mer["scf_revenue_account"]
            rows.append(row)
    if rows:
        df = pd.concat([df, pd.DataFrame(rows)], ignore_index=True)
    df["event_ts"] = pd.to_datetime(df["event_ts"])
    return df.sort_values("event_ts", kind="mergesort").reset_index(drop=True)


def assign_hard_cases(df: pd.DataFrame) -> pd.DataFrame:
    """Assign hard_case from the actual conditions, after all mutations."""
    df["hard_case"] = "none"
    burst = (df["burst_id"] >= 0) & df["burst_size"].between(HARD_BURST_MIN, HARD_BURST_MAX)
    new_device = df["device_age_days"] < 7
    small = df["amount_dzd"].between(HARD_AMOUNT_MIN, HARD_AMOUNT_MAX)
    fraud = burst & new_device & small & (df["is_fraud"] == 1)
    legit = burst & new_device & small & (df["is_fraud"] == 0)
    df.loc[fraud, "hard_case"] = "fraud_small_burst_new_device"
    df.loc[legit, "hard_case"] = "legit_small_burst_new_device"
    return df


def cap_to_size(df: pd.DataFrame) -> pd.DataFrame:
    """Keep all fraud/hard-case rows plus a random rest, capped at N_TX rows."""
    keep = df["is_fraud"].eq(1) | df["hard_case"].ne("none")
    keep_idx = df.index[keep]
    if len(keep_idx) > N_TX:
        # never silently overflow the requested size: preserve every hard case,
        # then keep a deterministic sample of the remaining fraud rows
        hard_idx = df.index[df["hard_case"].ne("none")]
        other_idx = keep_idx.difference(hard_idx)
        budget = max(0, N_TX - len(hard_idx))
        trim_rng = np.random.default_rng(RNG_SEED + 202)
        chosen = trim_rng.choice(other_idx.to_numpy(), size=min(budget, len(other_idx)), replace=False)
        keep_idx = hard_idx.union(pd.Index(chosen))
    if len(keep_idx) > N_TX:
        raise ValueError(f"hard cases alone ({len(keep_idx)}) exceed N_TX={N_TX}")
    rest = df.drop(index=keep_idx).sample(n=N_TX - len(keep_idx), random_state=RNG_SEED)
    return pd.concat([df.loc[keep_idx], rest])


def opacify_device_ids(df: pd.DataFrame, rng: np.random.Generator) -> pd.DataFrame:
    """Replace internal device keys with opaque D-000001 ids in shuffled order.

    The shuffle matters: a block-sequential assignment (all payer devices first,
    attack devices later) would leak the scenario through the numeric range.
    """
    keys = pd.unique(df["device_id"])
    ids = np.array([f"D-{i + 1:06d}" for i in range(len(keys))])
    mapping = dict(zip(keys, ids[rng.permutation(len(keys))]))
    df["device_id"] = df["device_id"].map(mapping)
    return df


def calibrate_amounts(df: pd.DataFrame) -> pd.DataFrame:
    """Match each channel's mean amount to the official GIE 2025 average.

    The lognormal shape (sigma) is untouched; a per-channel factor corrects the
    composition effect of the deliberately oversampled fraud/burst rows and of
    the cap. Applied once, on the final table.
    """
    for ch, (_, target, _) in CHANNEL_CFG.items():
        mask = df["channel"] == ch
        if not mask.any():
            continue
        cur = float(df.loc[mask, "amount_dzd"].mean())
        df.loc[mask, "amount_dzd"] = np.round(
            np.clip(df.loc[mask, "amount_dzd"] * (target / cur), 50, 1_000_000), 2)
    return df


def add_velocity_features(df: pd.DataFrame) -> pd.DataFrame:
    """Backward 1-hour velocity windows on the final stream.

    Window definition: [t - 1h, t], closed on both ends. Rows sharing the same
    event_ts are therefore all inside each other's window: a timestamp is a
    simultaneous instant, not a future one. Equal timestamps are tie-broken for
    display by the stable event_ts sort, but the window value is tie-agnostic.

    The window is a numpy timedelta64, never a raw tick count: pandas stores
    event_ts as datetime64[us] (pandas 3.x), so multiplying a tick constant
    would silently produce a 1000-hour window (3600 s * 1e9 us).
    """
    df = df.sort_values("event_ts", kind="mergesort").reset_index(drop=True)
    t = df["event_ts"].to_numpy()  # datetime64; unit comes from pandas
    amt = df["amount_dzd"].to_numpy()
    window = np.timedelta64(1, "h")
    for entity in ("payer_id", "device_id", "merchant_id"):
        df[f"{entity}_txn_count_1h"] = 0
        df[f"{entity}_amount_sum_1h"] = 0.0
        for _, idx in df.groupby(entity, sort=False).indices.items():
            idx = np.sort(idx)
            ts = t[idx]
            a = amt[idx]
            cum = np.concatenate([[0.0], np.cumsum(a)])
            ends = np.searchsorted(ts, ts, side="right")
            starts = np.searchsorted(ts, ts - window, side="left")
            df.loc[idx, f"{entity}_txn_count_1h"] = ends - starts
            df.loc[idx, f"{entity}_amount_sum_1h"] = np.round(cum[ends] - cum[starts], 2)
    df["device_is_new"] = (df["device_age_days"] < 7).astype("int8")
    return df


def assign_split(df: pd.DataFrame) -> pd.DataFrame:
    train_end = PERIOD_START + pd.DateOffset(months=TRAIN_MONTHS)
    val_end = train_end + pd.DateOffset(months=VAL_MONTHS)
    ts = df["event_ts"]
    df["split"] = np.select([ts < train_end, ts < val_end], ["train", "val"], default="test")
    return df


def derive_fields(df: pd.DataFrame) -> pd.DataFrame:
    """Derive every time/network column once, from the final underlying values."""
    df["ip_mismatch"] = (df["ip_wilaya"] != df["payer_home_wilaya"]).astype("int8")
    df["geo_mismatch"] = (df["ip_wilaya"] != df["merchant_wilaya"]).astype("int8")
    df["hour_of_day"] = df["event_ts"].dt.hour.astype("int8")
    df["is_night"] = df["hour_of_day"].isin(NIGHT_HOURS).astype("int8")
    return df


def finalize(df: pd.DataFrame) -> pd.DataFrame:
    df = df.reset_index(drop=True)
    df.insert(0, "txn_id", [f"TX-{i:08d}" for i in range(len(df))])
    df.insert(1, "source", "gie_calibrated_simulation")
    df.insert(2, "is_simulated", 1)
    df["label_source"] = "simulated_scenario"
    cols = [
        "txn_id", "source", "is_simulated", "event_ts", "channel", "amount_dzd",
        "merchant_id", "merchant_name", "merchant_sector_naa", "merchant_sector_label",
        "merchant_wilaya", "scf_revenue_account",
        "payer_id", "payer_home_wilaya", "ip_wilaya", "ip_mismatch", "geo_mismatch",
        "device_id", "device_os", "device_age_days", "device_is_new", "hour_of_day",
        "is_night", "failed_pins_1h",
        "payer_id_txn_count_1h", "payer_id_amount_sum_1h", "device_id_txn_count_1h",
        "merchant_id_txn_count_1h",
        "is_fraud", "fraud_scenario", "label_source", "hard_case", "split",
    ]
    df = df[cols].rename(columns={
        "payer_id_txn_count_1h": "payer_txn_count_1h",
        "payer_id_amount_sum_1h": "payer_amount_sum_1h",
        "device_id_txn_count_1h": "device_txn_count_1h",
        "merchant_id_txn_count_1h": "merchant_txn_count_1h",
    })
    df["fraud_scenario"] = df["fraud_scenario"].fillna("none")
    return df


def main() -> None:
    REF.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    DOC.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(RNG_SEED)

    # ---- real reference data
    write_gie_reference()
    fx = load_fx_usd_dzd()
    branches = load_branches_wilaya()
    ons = parse_ons_agents()
    if set(branches["wilaya"]) != set(ons["wilaya"]):
        raise ValueError(f"wilaya vocabulary mismatch: BoA-only {sorted(set(branches['wilaya']) - set(ons['wilaya']))}, "
                         f"ONS-only {sorted(set(ons['wilaya']) - set(branches['wilaya']))}")
    onca = write_onca_reference()
    zero_branch = branches.loc[branches["branches_2023"] == 0, "wilaya"].tolist()
    print(f"reference: GIE activity, FX {len(fx)} rows, {len(branches)} wilayas "
          f"(all matched to ONS; 0 branches in 2023: {zero_branch}), ONS {len(ons)} rows, ONCA {len(onca)} mappings")

    # ---- synthetic transaction table
    merchants = build_merchants(ons, rng=rng)
    payers = build_payers(branches, rng=rng)
    df = generate_transactions(merchants, payers, rng)
    df = apply_scenarios(df, rng)
    df = add_legit_hard_cases(df, rng, merchants)
    df = assign_hard_cases(df)

    # cap first, then derive every window/derived column on the final stream
    df = cap_to_size(df)
    df = df.sort_values("event_ts", kind="mergesort").reset_index(drop=True)
    df = opacify_device_ids(df, np.random.default_rng(RNG_SEED + 303))
    df = calibrate_amounts(df)
    df = add_velocity_features(df)
    df = assign_split(df)
    df = derive_fields(df)
    df = finalize(df)

    df.to_parquet(OUT / "qr_payments_algeria.parquet", index=False)

    hard = df[df["hard_case"] != "none"].copy()
    hard.to_parquet(OUT / "hard_cases.parquet", index=False)

    official = {ch: (vol, avg) for ch, (vol, avg, _) in CHANNEL_CFG.items()}
    total_vol = sum(v for v, _ in official.values())
    calibration = {}
    for ch, g in df.groupby("channel"):
        vol, avg = official[ch]
        calibration[ch] = {
            "official_avg": avg,
            "simulated_mean": round(float(g["amount_dzd"].mean()), 2),
            "rel_pct": round(float((g["amount_dzd"].mean() / avg - 1) * 100), 3),
            "official_share": round(vol / total_vol, 4),
            "simulated_share": round(len(g) / len(df), 4),
        }
    months = df["event_ts"].dt.to_period("M")
    month_share = {str(k): round(float(v / len(df)), 4) for k, v in months.value_counts().sort_index().items()}
    month_target = {m: round(float(v / sum(x for _, x, _, _ in GIE_TPE_MONTHLY)), 4)
                    for m, v, _, _ in GIE_TPE_MONTHLY}

    stats = {
        "rows": int(len(df)),
        "fraud": int(df["is_fraud"].sum()),
        "fraud_rate": float(df["is_fraud"].mean()),
        "period": [str(df["event_ts"].min()), str(df["event_ts"].max())],
        "channels": df["channel"].value_counts().to_dict(),
        "amount_dzd": {
            ch: {"mean": round(float(g["amount_dzd"].mean()), 2), "median": round(float(g["amount_dzd"].median()), 2)}
            for ch, g in df.groupby("channel")
        },
        "calibration": calibration,
        "month_share": month_share,
        "month_target": month_target,
        "split": {k: int(v) for k, v in df["split"].value_counts().items()},
        "split_fraud": {k: int(v) for k, v in df.groupby("split")["is_fraud"].sum().items()},
        "split_time": {k: [str(g["event_ts"].min()), str(g["event_ts"].max())] for k, g in df.groupby("split")},
        "fraud_scenarios": df.loc[df["is_fraud"] == 1, "fraud_scenario"].value_counts().to_dict(),
        "merchants": int(df["merchant_id"].nunique()),
        "payers": int(df["payer_id"].nunique()),
        "wilayas": int(df["merchant_wilaya"].nunique()),
        "wilayas_payer_home": int(df["payer_home_wilaya"].nunique()),
        "sectors": int(df["merchant_sector_naa"].nunique()),
        "devices": int(df["device_id"].nunique()),
        "device_is_new": {
            "rows": int(df["device_is_new"].sum()),
            "fraud": int(df.loc[df["device_is_new"] == 1, "is_fraud"].sum()),
            "precision": round(float(df.loc[df["device_is_new"] == 1, "is_fraud"].mean()), 4),
        },
        "failed_pins_1h": {
            "rows_gt0": int((df["failed_pins_1h"] > 0).sum()),
            "fraud_gt0": int(((df["failed_pins_1h"] > 0) & (df["is_fraud"] == 1)).sum()),
            "legit_gt0": int(((df["failed_pins_1h"] > 0) & (df["is_fraud"] == 0)).sum()),
            "by_scenario": df.loc[df["failed_pins_1h"] > 0, "fraud_scenario"].value_counts().to_dict(),
        },
        "hard_case_rows": int(len(hard)),
        "hard_case_types": hard["hard_case"].value_counts().to_dict(),
        "hard_case_fraud_rows": int((hard["hard_case"].str.startswith("fraud")).sum()),
        "hard_case_legit_rows": int((hard["hard_case"].str.startswith("legit")).sum()),
    }
    (OUT / "dataset_stats.json").write_text(json.dumps(stats, indent=2), encoding="utf-8")
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
