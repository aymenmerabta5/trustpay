/** Money is integer minor units only. Never floats for storage or arithmetic. */

export interface Money {
  readonly amountMinor: number;
  readonly currency: string;
}

const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

export function isValidCurrencyCode(currency: string): boolean {
  return CURRENCY_CODE_PATTERN.test(currency.trim().toUpperCase());
}

export function normalizeCurrencyCode(currency: string): string {
  const normalized = currency.trim().toUpperCase();
  if (!CURRENCY_CODE_PATTERN.test(normalized)) {
    throw new Error(`Invalid currency code: ${currency}`);
  }
  return normalized;
}

function assertIntegerMinor(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new Error(`Amount must be an integer number of minor units: ${amountMinor}`);
  }
}

export function createMoney(amountMinor: number, currency: string): Money {
  assertIntegerMinor(amountMinor);
  return { amountMinor, currency: normalizeCurrencyCode(currency) };
}

export function zeroMoney(currency: string): Money {
  return createMoney(0, currency);
}

function assertSameCurrency(a: Money, b: Money): void {
  if (normalizeCurrencyCode(a.currency) !== normalizeCurrencyCode(b.currency)) {
    throw new Error(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
}

export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return createMoney(a.amountMinor + b.amountMinor, a.currency);
}

export function subMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return createMoney(a.amountMinor - b.amountMinor, a.currency);
}

export function negateMoney(money: Money): Money {
  return createMoney(-money.amountMinor, money.currency);
}

export function absMoney(money: Money): Money {
  return createMoney(Math.abs(money.amountMinor), money.currency);
}

export function compareMoney(a: Money, b: Money): -1 | 0 | 1 {
  assertSameCurrency(a, b);
  if (a.amountMinor < b.amountMinor) return -1;
  if (a.amountMinor > b.amountMinor) return 1;
  return 0;
}

export function isZeroMoney(money: Money): boolean {
  return money.amountMinor === 0;
}

export function isNegativeMoney(money: Money): boolean {
  return money.amountMinor < 0;
}

export function sumMoney(values: readonly Money[]): Money {
  if (values.length === 0) throw new Error("Cannot sum an empty list of Money values");
  const currency = normalizeCurrencyCode(values[0]!.currency);
  let total = 0;
  for (const value of values) {
    assertSameCurrency(value, { amountMinor: 0, currency });
    total += value.amountMinor;
  }
  return createMoney(total, currency);
}

const exponentCache = new Map<string, number>();

export function exponentForCurrency(currency: string): number {
  const code = normalizeCurrencyCode(currency);
  const cached = exponentCache.get(code);
  if (cached !== undefined) return cached;
  let exponent: number;
  try {
    exponent =
      new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions()
        .maximumFractionDigits ?? 2;
  } catch {
    exponent = 2;
  }
  exponentCache.set(code, exponent);
  return exponent;
}

/** Parses a decimal string such as "12.34" or "-5" into integer minor units. */
export function parseMoney(value: string, currency: string): Money {
  const code = normalizeCurrencyCode(currency);
  const exponent = exponentForCurrency(code);
  const trimmed = value.trim();
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) throw new Error(`Invalid money amount: ${value}`);
  const [, sign, wholePart = "0", fractionPart = ""] = match;
  if (fractionPart.length > exponent) {
    throw new Error(`Too many decimal places for ${code}: ${value}`);
  }
  const fraction = fractionPart.padEnd(exponent, "0");
  const minor =
    Number.parseInt(wholePart, 10) * 10 ** exponent +
    (fraction ? Number.parseInt(fraction, 10) : 0);
  return createMoney(sign === "-" ? -minor : minor, code);
}

export function formatMoney(money: Money, locale = "en"): string {
  const code = normalizeCurrencyCode(money.currency);
  assertIntegerMinor(money.amountMinor);
  const exponent = exponentForCurrency(code);
  return new Intl.NumberFormat(locale, { style: "currency", currency: code }).format(
    money.amountMinor / 10 ** exponent,
  );
}

export function formatAmountMinor(amountMinor: number, currency: string, locale = "en"): string {
  return formatMoney(createMoney(amountMinor, currency), locale);
}
