/**
 * One-off helper: creates a verified end-user account for manual UI testing.
 * Run with `bun scripts/create-qa-user.ts` (Bun auto-loads .env.local).
 */
import { eq } from "drizzle-orm";
import { db, pool } from "../src/index";
import { accounts, simulatedBankAccounts, userProfiles, users, wallets } from "../src/schema/index";
import { hashSeedPassword } from "../src/seed/base";

const USER_ID = "trustpay_qa";
const EMAIL = "qa.user@trustpay.test";
const PASSWORD = "TrustPay123!";
const USERNAME = "qauser";
const NAME = "QA User";
const CURRENCIES = ["DZD", "USD", "EUR", "MAD"] as const;

async function main(): Promise<void> {
  const passwordHash = await hashSeedPassword(PASSWORD);

  await db
    .insert(users)
    .values({
      id: USER_ID,
      name: NAME,
      email: EMAIL,
      emailVerified: true,
      role: "user",
    })
    .onConflictDoUpdate({
      target: users.email,
      set: { name: NAME, emailVerified: true, role: "user" },
    });

  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, EMAIL));
  const userId = user!.id;

  await db
    .insert(accounts)
    .values({
      id: `${userId}_account`,
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
    })
    .onConflictDoUpdate({
      target: [accounts.providerId, accounts.accountId],
      set: { password: passwordHash },
    });

  await db
    .insert(userProfiles)
    .values({
      userId,
      username: USERNAME,
      displayName: NAME,
      kycStatus: "verified",
      kycLevel: "basic",
    })
    .onConflictDoUpdate({
      target: userProfiles.userId,
      set: { username: USERNAME, displayName: NAME, kycStatus: "verified", kycLevel: "basic" },
    });

  for (const currency of CURRENCIES) {
    const existing = await db.select().from(wallets).where(eq(wallets.ownerUserId, userId));
    if (!existing.some((wallet) => wallet.currency === currency && wallet.kind === "user")) {
      await db.insert(wallets).values({
        ownerUserId: userId,
        kind: "user",
        label: `${USERNAME} ${currency}`,
        currency,
        balanceMinor: 0,
        heldMinor: 0,
        status: "active",
      });
    }
  }

  const [existingBank] = await db
    .select({ id: simulatedBankAccounts.id })
    .from(simulatedBankAccounts)
    .where(eq(simulatedBankAccounts.userId, userId))
    .limit(1);
  if (!existingBank) {
    await db.insert(simulatedBankAccounts).values({
      userId,
      accountLabel: "QA Test Bank USD",
      accountNumberMasked: "DE89 •••• 4242",
      currency: "USD",
      status: "active",
      isDefault: true,
    });
  }

  console.log(`[qa] user ready: ${EMAIL} / ${PASSWORD} (id: ${userId})`);
}

main()
  .catch((error) => {
    console.error("[qa] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
