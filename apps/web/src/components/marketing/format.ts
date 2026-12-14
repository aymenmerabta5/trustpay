export type MarketingCurrency = "USD" | "EUR" | "MAD";

/** Formats simulated marketing amounts for the active locale. */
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
