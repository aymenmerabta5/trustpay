import { exponentForCurrency } from "@repo/kernel";

export function formatMerchantAmount(
  amountMinor: number,
  currency: string,
  locale: string,
): string {
  const exponent = exponentForCurrency(currency);
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    amountMinor / 10 ** exponent,
  );
}

export function formatMerchantDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

/** Buyer-facing payment path for a product payment link. */
export function paymentLinkPath(slug: string): string {
  return `/pay/${slug}`;
}
