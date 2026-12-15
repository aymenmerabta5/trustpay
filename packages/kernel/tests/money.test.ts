import { describe, expect, it } from "bun:test";
import {
  addMoney,
  compareMoney,
  createMoney,
  exponentForCurrency,
  formatMoney,
  isNegativeMoney,
  isZeroMoney,
  negateMoney,
  normalizeCurrencyCode,
  parseMoney,
  subMoney,
  sumMoney,
  zeroMoney,
} from "../src/money";

describe("Money", () => {
  it("creates valid money and normalizes currency casing", () => {
    expect(createMoney(1234, "usd")).toEqual({ amountMinor: 1234, currency: "USD" });
    expect(normalizeCurrencyCode(" eur ")).toBe("EUR");
  });

  it("rejects fractional minor units and invalid currency codes", () => {
    expect(() => createMoney(1.5, "USD")).toThrow();
    expect(() => createMoney(100, "US")).toThrow();
    expect(() => createMoney(100, "US1")).toThrow();
  });

  it("adds, subtracts, negates and compares in integer minor units", () => {
    const a = createMoney(1000, "USD");
    const b = createMoney(250, "USD");
    expect(addMoney(a, b).amountMinor).toBe(1250);
    expect(subMoney(a, b).amountMinor).toBe(750);
    expect(negateMoney(a).amountMinor).toBe(-1000);
    expect(compareMoney(a, b)).toBe(1);
    expect(compareMoney(b, a)).toBe(-1);
    expect(compareMoney(a, createMoney(1000, "USD"))).toBe(0);
    expect(isZeroMoney(zeroMoney("DZD"))).toBe(true);
    expect(isNegativeMoney(createMoney(-1, "EUR"))).toBe(true);
    expect(sumMoney([a, b, negateMoney(b)]).amountMinor).toBe(1000);
  });

  it("rejects cross-currency arithmetic", () => {
    expect(() => addMoney(createMoney(1, "USD"), createMoney(1, "EUR"))).toThrow();
  });

  it("parses decimal strings without floating point drift", () => {
    expect(parseMoney("12.34", "USD").amountMinor).toBe(1234);
    expect(parseMoney("-0.05", "USD").amountMinor).toBe(-5);
    expect(parseMoney("7", "DZD").amountMinor).toBe(700);
    expect(parseMoney("100", "JPY").amountMinor).toBe(100);
    expect(exponentForCurrency("JPY")).toBe(0);
    expect(() => parseMoney("1.234", "USD")).toThrow();
    expect(() => parseMoney("abc", "USD")).toThrow();
  });

  it("formats with Intl.NumberFormat by currency", () => {
    expect(formatMoney(createMoney(1234, "USD"))).toContain("12.34");
    expect(formatMoney(createMoney(700, "DZD"))).toContain("7");
  });
});
