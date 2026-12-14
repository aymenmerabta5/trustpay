// Pure ledger invariants. This module intentionally has no
// `server-only` or database imports so it can be unit-tested directly
// with `bun test` (see packages/services/tests/ledger.test.ts).
import type { LedgerEntryInput } from "./contracts";
import { LedgerError } from "./errors";

const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export function normalizeCurrency(currency: string): string {
  const normalized = currency.trim().toUpperCase();
  if (!CURRENCY_PATTERN.test(normalized)) {
    throw new LedgerError("LEDGER_INVALID_ENTRY", `Invalid currency code: ${currency}`);
  }
  return normalized;
}

/**
 * Pure invariant: a posting is valid only when every entry is a non-zero
 * integer in one currency and the signed amounts sum to exactly zero.
 */
export function validateBalancedEntries(entries: readonly LedgerEntryInput[]): LedgerEntryInput[] {
  if (entries.length < 2) {
    throw new LedgerError("LEDGER_INVALID_ENTRY", "A posting needs at least two entries");
  }
  let currency: string | null = null;
  let sum = 0;
  const normalized: LedgerEntryInput[] = [];
  for (const entry of entries) {
    if (!entry.walletId.trim()) {
      throw new LedgerError("LEDGER_INVALID_ENTRY", "Entry walletId is required");
    }
    if (!Number.isSafeInteger(entry.amountMinor) || entry.amountMinor === 0) {
      throw new LedgerError(
        "LEDGER_INVALID_AMOUNT",
        "Entry amountMinor must be a non-zero integer",
      );
    }
    const entryCurrency = normalizeCurrency(entry.currency);
    if (currency === null) currency = entryCurrency;
    if (entryCurrency !== currency) {
      throw new LedgerError(
        "LEDGER_WALLET_CURRENCY_MISMATCH",
        "All entries in a posting must share one currency",
      );
    }
    sum += entry.amountMinor;
    normalized.push({ ...entry, currency: entryCurrency });
  }
  if (sum !== 0) {
    throw new LedgerError("LEDGER_UNBALANCED", `Ledger entries must sum to zero, got ${sum}`);
  }
  return normalized;
}

export function computeWalletDeltas(entries: readonly LedgerEntryInput[]): Map<string, number> {
  const deltas = new Map<string, number>();
  for (const entry of entries) {
    deltas.set(entry.walletId, (deltas.get(entry.walletId) ?? 0) + entry.amountMinor);
  }
  return deltas;
}
