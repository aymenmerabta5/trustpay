import { and, eq } from "drizzle-orm";
import { simulatedBankAccounts } from "../schema/index";
import type { SeedContext } from "./index";
import { SEED_USERS } from "./base";

/**
 * A03 seed data: one simulated bank account (USD, default) per persona
 * with a test instrument, plus a EUR account for alice. Idempotent:
 * accounts are keyed by (user, masked number, currency).
 */
const SEED_BANK_ACCOUNTS: {
  userKey: (typeof SEED_USERS)[number]["key"];
  label: string;
  accountNumberMasked: string;
  currency: string;
}[] = [
  {
    userKey: "alice",
    label: "Alice Test Bank USD",
    accountNumberMasked: "DE89 •••• 4821",
    currency: "USD",
  },
  {
    userKey: "alice",
    label: "Alice Test Bank EUR",
    accountNumberMasked: "FR14 •••• 9034",
    currency: "EUR",
  },
  {
    userKey: "bob",
    label: "Bob Test Bank USD",
    accountNumberMasked: "DE89 •••• 7710",
    currency: "USD",
  },
  {
    userKey: "merchant",
    label: "Meridian Test Bank USD",
    accountNumberMasked: "DE89 •••• 2210",
    currency: "USD",
  },
  {
    userKey: "attacker",
    label: "Mallory Test Bank USD",
    accountNumberMasked: "DE89 •••• 0666",
    currency: "USD",
  },
];

export async function seedWallet(ctx: SeedContext): Promise<void> {
  const { db } = ctx;
  const userIdByKey = new Map(SEED_USERS.map((user) => [user.key, `trustpay_${user.key}`]));

  for (const account of SEED_BANK_ACCOUNTS) {
    const userId = userIdByKey.get(account.userKey);
    if (!userId) continue;
    const [existing] = await db
      .select({ id: simulatedBankAccounts.id })
      .from(simulatedBankAccounts)
      .where(
        and(
          eq(simulatedBankAccounts.userId, userId),
          eq(simulatedBankAccounts.accountNumberMasked, account.accountNumberMasked),
          eq(simulatedBankAccounts.currency, account.currency),
        ),
      )
      .limit(1);
    if (existing) continue;
    const isFirstForUser = account.currency === "USD";
    await db.insert(simulatedBankAccounts).values({
      userId,
      accountLabel: account.label,
      accountNumberMasked: account.accountNumberMasked,
      currency: account.currency,
      status: "active",
      isDefault: isFirstForUser,
    });
  }
}
