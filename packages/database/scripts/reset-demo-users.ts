/**
 * One-off helper: removes every non-admin user (with the demo records that
 * reference them) and seeds a batch of random DZD users so the admin Users
 * screen shows varied roles, statuses, incomes, spendings and risk levels.
 *
 * Run with `bun scripts/reset-demo-users.ts` (Bun auto-loads .env.local).
 */
import { eq, inArray, ne, or } from "drizzle-orm";
import { db, pool } from "../src/index";
import {
  accounts,
  checkoutSessions,
  disputes,
  invoices,
  ledgerEntries,
  merchants,
  paymentLinks,
  paymentRequests,
  products,
  recurringPayments,
  refunds,
  simulatedBankAccounts,
  transfers,
  userProfiles,
  users,
  walletTopups,
  walletWithdrawals,
  wallets,
} from "../src/schema/index";
import { SEED_PASSWORD, hashSeedPassword } from "../src/seed/base";

const RANDOM_USER_COUNT = 24;
const DZD_MINOR = 100;
const FIRST_NAMES = [
  "Yacine",
  "Amina",
  "Karim",
  "Lila",
  "Sofiane",
  "Nadia",
  "Mehdi",
  "Ines",
  "Rachid",
  "Samira",
  "Walid",
  "Yasmine",
  "Adel",
  "Kahina",
  "Bilal",
  "Meriem",
  "Hicham",
  "Djamila",
  "Anis",
  "Rania",
  "Farid",
  "Souad",
  "Nabil",
  "Lamia",
] as const;
const LAST_NAMES = [
  "Boumediene",
  "Belkacem",
  "Haddad",
  "Mansouri",
  "Boudiaf",
  "Chaoui",
  "Zerrouki",
  "Benhamou",
  "Ouali",
  "Khelifi",
  "Benali",
  "Saidi",
  "Merabet",
  "Lounis",
  "Tebbal",
  "Guerroudj",
  "Ferhat",
  "Brahimi",
  "Cherif",
  "Meziane",
  "Amrani",
  "Taleb",
  "Bouzid",
  "Djebbar",
] as const;

function pick<T>(values: readonly T[]): T {
  return values[Math.floor(Math.random() * values.length)]!;
}

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".");
}

function randomDzdMinor(minDzd: number, maxDzd: number): number {
  return randomInt(minDzd, maxDzd) * DZD_MINOR;
}

async function deleteNonAdminUsers(): Promise<number> {
  return await db.transaction(async (transaction) => {
    const nonAdmins = await transaction
      .select({ id: users.id })
      .from(users)
      .where(ne(users.role, "admin"));
    const ids = nonAdmins.map((row) => row.id);
    if (ids.length === 0) return 0;

    // Restrict FKs from financial/demo records: clear them before the users.
    const ownedMerchants = await transaction
      .select({ id: merchants.id })
      .from(merchants)
      .where(inArray(merchants.ownerUserId, ids));
    const merchantIds = ownedMerchants.map((merchant) => merchant.id);
    if (merchantIds.length > 0) {
      await transaction
        .delete(checkoutSessions)
        .where(inArray(checkoutSessions.merchantId, merchantIds));
      await transaction.delete(invoices).where(inArray(invoices.merchantId, merchantIds));
      await transaction.delete(paymentLinks).where(inArray(paymentLinks.merchantId, merchantIds));
      await transaction
        .delete(recurringPayments)
        .where(inArray(recurringPayments.merchantId, merchantIds));
      await transaction.delete(products).where(inArray(products.merchantId, merchantIds));
      await transaction.delete(merchants).where(inArray(merchants.id, merchantIds));
    }
    await transaction.delete(checkoutSessions).where(inArray(checkoutSessions.payerUserId, ids));
    await transaction.delete(invoices).where(inArray(invoices.payerUserId, ids));
    await transaction.delete(refunds).where(inArray(refunds.requesterUserId, ids));
    await transaction.delete(disputes).where(inArray(disputes.openedByUserId, ids));
    await transaction.delete(paymentLinks).where(inArray(paymentLinks.createdByUserId, ids));
    await transaction.delete(recurringPayments).where(inArray(recurringPayments.payerUserId, ids));
    await transaction.delete(paymentRequests).where(inArray(paymentRequests.requesterUserId, ids));
    await transaction.delete(walletWithdrawals).where(inArray(walletWithdrawals.userId, ids));
    await transaction.delete(walletTopups).where(inArray(walletTopups.userId, ids));
    await transaction
      .delete(transfers)
      .where(or(inArray(transfers.senderUserId, ids), inArray(transfers.recipientUserId, ids)));

    // Ledger entries pin their wallets with a restrict FK; wallets themselves
    // cascade from the user, so the entries must go first.
    const ownedWallets = await transaction
      .select({ id: wallets.id })
      .from(wallets)
      .where(inArray(wallets.ownerUserId, ids));
    const walletIds = ownedWallets.map((wallet) => wallet.id);
    if (walletIds.length > 0) {
      await transaction.delete(ledgerEntries).where(inArray(ledgerEntries.walletId, walletIds));
    }

    const deleted = await transaction
      .delete(users)
      .where(inArray(users.id, ids))
      .returning({ id: users.id });
    return deleted.length;
  });
}

async function seedRandomUsers(): Promise<void> {
  const passwordHash = await hashSeedPassword(SEED_PASSWORD);
  for (let index = 0; index < RANDOM_USER_COUNT; index += 1) {
    const key = String(index + 1).padStart(2, "0");
    const userId = `trustpay_demo_${key}`;
    const firstName = FIRST_NAMES[index % FIRST_NAMES.length]!;
    const lastName = pick(LAST_NAMES);
    const name = `${firstName} ${lastName}`;
    const suffix = slugify(`${firstName}.${lastName}`) + key;
    const incomeMinor = randomDzdMinor(25_000, 250_000);
    // 0x to 2.6x income so all three fraud risk levels appear.
    const monthlySpendMinor =
      Math.random() < 0.1 ? 0 : Math.round(incomeMinor * Math.random() * 2.6);
    const banned = Math.random() < 0.12;

    await db.insert(users).values({
      id: userId,
      name,
      email: `${suffix}@trustpay.test`,
      emailVerified: Math.random() < 0.8,
      role: "user",
      banned,
      banReason: banned ? "Suspended for a fraud review" : null,
      incomeMinor,
      monthlySpendMinor,
    });

    await db.insert(accounts).values({
      id: `${userId}_account`,
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
    });

    await db.insert(userProfiles).values({
      userId,
      username: suffix,
      displayName: name,
      kycStatus: pick(["verified", "verified", "pending", "not_submitted"]),
      kycLevel: pick(["basic", "basic", "full", "none"]),
    });

    await db.insert(wallets).values({
      ownerUserId: userId,
      kind: "user",
      label: `${suffix} DZD`,
      currency: "DZD",
      balanceMinor: randomDzdMinor(0, 300_000),
      heldMinor: 0,
      status: pick(["active", "active", "active", "frozen"]),
    });

    await db.insert(simulatedBankAccounts).values({
      userId,
      accountLabel: `${suffix} DZD`,
      accountNumberMasked: `DZ•• •••• ${key}${randomInt(10, 99)}`,
      currency: "DZD",
      status: "active",
      isDefault: true,
    });
  }
}

async function main(): Promise<void> {
  const deleted = await deleteNonAdminUsers();
  const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
  await seedRandomUsers();
  console.log(
    `[reset] deleted ${deleted} non-admin users, kept ${admins.length} admins, seeded ${RANDOM_USER_COUNT} random users (${SEED_PASSWORD})`,
  );
}

main()
  .catch((error) => {
    console.error("[reset] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
