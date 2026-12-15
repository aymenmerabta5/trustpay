import { TransferError } from "./errors";

/**
 * Pure transfer policy: fees, simulated FX, identifier normalization.
 * No `server-only`/DB imports so this is directly `bun test`-able.
 *
 * Fee model (LEDGER.md): consumer-to-consumer same-currency transfers are
 * free. Cross-currency transfers pay a simulated FX fee in the sender
 * currency (config const below); conversion uses fixed simulated rates
 * against DZD. System/clearing wallets absorb the FX legs.
 */
export const TRANSFER_FEE_POLICY = {
  /** Same-currency P2P fee in basis points: free by default. */
  sameCurrencyFeeBps: 0,
  /** Cross-currency FX fee in basis points of the gross amount. */
  fxFeeBps: 100,
  /** Cross-currency FX fee floor, in sender-currency minor units. */
  fxFeeMinMinor: 50,
  /** Cross-currency FX fee ceiling, in sender-currency minor units. */
  fxFeeMaxMinor: 500,
} as const;

/** Money requests default to a 7-day expiry when none is supplied. */
export const PAYMENT_REQUEST_DEFAULT_EXPIRY_DAYS = 7;

interface FxRate {
  numerator: number;
  denominator: number;
}

/** Fixed simulated rates: recipient minor units per sender minor unit. */
export const SIMULATED_FX_RATES: Readonly<Record<string, FxRate>> = {
  "DZD:USD": { numerator: 1, denominator: 134 },
  "USD:DZD": { numerator: 134, denominator: 1 },
  "DZD:EUR": { numerator: 100, denominator: 14565 },
  "EUR:DZD": { numerator: 14565, denominator: 100 },
  "USD:EUR": { numerator: 92, denominator: 100 },
  "EUR:USD": { numerator: 108, denominator: 100 },
};

export function normalizeCurrencyCode(currency: string): string {
  const normalized = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new TransferError("TRANSFER_INVALID_CURRENCY", "Currency code is invalid");
  }
  return normalized;
}

export function assertPositiveAmountMinor(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new TransferError(
      "TRANSFER_INVALID_AMOUNT",
      "Amount must be a positive integer number of minor units",
    );
  }
}

export interface TransferFeeQuote {
  feeMinor: number;
  netMinor: number;
  isCrossCurrency: boolean;
}

export function computeTransferFee(input: {
  amountMinor: number;
  currency: string;
  recipientCurrency?: string | null;
}): TransferFeeQuote {
  assertPositiveAmountMinor(input.amountMinor);
  const currency = normalizeCurrencyCode(input.currency);
  const recipientCurrency = input.recipientCurrency
    ? normalizeCurrencyCode(input.recipientCurrency)
    : currency;
  const isCrossCurrency = recipientCurrency !== currency;
  if (!isCrossCurrency) {
    return { feeMinor: 0, netMinor: input.amountMinor, isCrossCurrency: false };
  }
  const bpsFee = Math.ceil((input.amountMinor * TRANSFER_FEE_POLICY.fxFeeBps) / 10_000);
  const bounded = Math.min(
    Math.max(bpsFee, TRANSFER_FEE_POLICY.fxFeeMinMinor),
    TRANSFER_FEE_POLICY.fxFeeMaxMinor,
  );
  // Never let the fee consume the whole transfer.
  const feeMinor = Math.min(bounded, Math.max(0, input.amountMinor - 1));
  return { feeMinor, netMinor: input.amountMinor - feeMinor, isCrossCurrency: true };
}

/** Converts minor units between currencies at the fixed simulated rate. */
export function convertFxMinor(
  amountMinor: number,
  fromCurrency: string,
  toCurrency: string,
): number {
  const from = normalizeCurrencyCode(fromCurrency);
  const to = normalizeCurrencyCode(toCurrency);
  if (from === to) return amountMinor;
  const rate = SIMULATED_FX_RATES[`${from}:${to}`];
  if (!rate) {
    throw new TransferError(
      "TRANSFER_FX_PAIR_UNSUPPORTED",
      "Cross-currency conversion is not available for this currency pair",
    );
  }
  return Math.floor((amountMinor * rate.numerator) / rate.denominator);
}

export type RecipientIdentifierKind = "username" | "email" | "phone" | "userId";

export interface NormalizedRecipientIdentifier {
  kind: RecipientIdentifierKind;
  /** Lower-cased for username/email; trimmed otherwise. */
  value: string;
  /** The identifier exactly as supplied (stored on the transfer row). */
  raw: string;
}

/**
 * Classifies a recipient identifier: `@username`, email, phone, or a raw
 * user id. Username/email matching is case-insensitive.
 */
export function normalizeRecipientIdentifier(identifier: string): NormalizedRecipientIdentifier {
  const raw = identifier.trim();
  if (raw.startsWith("@")) {
    return { kind: "username", value: raw.slice(1).trim().toLowerCase(), raw };
  }
  if (raw.includes("@")) {
    return { kind: "email", value: raw.toLowerCase(), raw };
  }
  if (/^\+?[\d][\d\s-]{6,}$/.test(raw)) {
    return { kind: "phone", value: raw.replace(/[\s-]/g, ""), raw };
  }
  return { kind: "userId", value: raw, raw };
}
