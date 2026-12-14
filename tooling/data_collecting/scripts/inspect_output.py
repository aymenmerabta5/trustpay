import pandas as pd

pd.set_option("display.width", 250)
pd.set_option("display.max_columns", 50)

df = pd.read_parquet("data/processed/qr_payments_algeria.parquet")
print("shape:", df.shape)
print("\ndtypes:\n", df.dtypes.to_string())
print("\nhead:\n", df.head(3).T.to_string())
print("\nnulls:", df.isna().sum()[df.isna().sum() > 0].to_dict())
print("\nip_mismatch:", df["ip_mismatch"].mean(), "| device_is_new:", df["device_is_new"].mean())
print("\ndevice_is_new by fraud:")
print(df.groupby("is_fraud")["device_is_new"].mean())
print("\nfraud rate by device_is_new:")
print(df.groupby("device_is_new")["is_fraud"].agg(["mean", "sum", "count"]))
print("\nfraud rate by channel:")
print(df.groupby("channel")["is_fraud"].agg(["mean", "sum", "count"]))
print("\npayer 1h count by fraud (median):")
print(df.groupby("is_fraud")["payer_txn_count_1h"].median())
print("\nwilaya top:", df["merchant_wilaya"].value_counts().head(5).to_dict())
print("\nsector share:", df["merchant_sector_naa"].value_counts(normalize=True).round(3).to_dict())
print("\namount min/max:", df["amount_dzd"].min(), df["amount_dzd"].max())

h = pd.read_parquet("data/processed/hard_cases.parquet")
print("\nhard cases shape:", h.shape)
print(h.groupby("hard_case")[["amount_dzd", "device_age_days", "payer_txn_count_1h"]].median().to_string())

ons = pd.read_csv("data/reference/ons_personnes_physiques_2023.csv")
print("\nONS sample:\n", ons.head(3).to_string())
print("ONS total agents:", ons["total"].sum())

gie = pd.read_csv("data/reference/gie_payment_activity.csv")
print("\nGIE rows:", len(gie))
print(gie[gie["year"] == 2025].to_string())
