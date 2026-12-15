export type MarketingCurrency = "DZD" | "USD" | "EUR" | "MAD";

/** Formats the simulated amounts shown in the marketing previews for the active locale. */
export function formatMarketingAmount(
  value: number,
  currency: MarketingCurrency,
  locale: string,
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export const previewBalances = [
  { currency: "DZD", value: 4280.65 },
  { currency: "EUR", value: 1940.2 },
  { currency: "MAD", value: 2150 },
] as const satisfies readonly { currency: MarketingCurrency; value: number }[];

export const walletQuickActions = ["send", "request", "pay"] as const;

export interface WalletActivityRow {
  id: "received" | "merchantPayment" | "transfer";
  name: string;
  value: number;
  direction: "in" | "out";
  status: "completed" | "pending";
}

export const walletActivity: readonly WalletActivityRow[] = [
  { id: "received", name: "Maya Chen", value: 45, direction: "in", status: "completed" },
  {
    id: "merchantPayment",
    name: "Meridian Store",
    value: 18.25,
    direction: "out",
    status: "completed",
  },
  { id: "transfer", name: "Bob Benali", value: 120, direction: "out", status: "pending" },
];

export const trustItems = [
  { titleKey: "balancesTitle", descriptionKey: "balancesDescription" },
  { titleKey: "currenciesTitle", descriptionKey: "currenciesDescription" },
  { titleKey: "ledgerTitle", descriptionKey: "ledgerDescription" },
  { titleKey: "sandboxTitle", descriptionKey: "sandboxDescription" },
] as const;

export const onboardingSteps = [
  { titleKey: "accountTitle", descriptionKey: "accountDescription" },
  { titleKey: "fundTitle", descriptionKey: "fundDescription" },
  { titleKey: "moveTitle", descriptionKey: "moveDescription" },
  { titleKey: "recordTitle", descriptionKey: "recordDescription" },
] as const;
