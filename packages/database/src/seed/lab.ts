import { and, eq } from "drizzle-orm";
import {
  accounts,
  auditLogs,
  contacts,
  ledgerEntries,
  ledgerTransactions,
  simulatedBankAccounts,
  userProfiles,
  users,
  wallets,
} from "../schema/index";
import type { SeedContext } from "./index";
import { hashSeedPassword } from "./base";

/**
 * A10 attack-lab personas (idempotent). Dedicated `trustpay_lab_*` users
 * with USD `kind='user'` wallets (the wallets the real wallet/transfers
 * services move — `getBalanceByOwnerCurrency` defaults to `kind='user'`),
 * matching `kind='lab'` sandbox wallets, a simulated USD bank account for
 * topups, and trusted-contact pairs used by the runner so the
 * `new_recipient_hold` rule does not mask structuring/velocity signals.
 *
 * Funding: one balanced `lab_funding -> lab user wallet` posting per
 * persona to the runner's known reset targets (see
 * `packages/services/src/lab/pure.ts` `LAB_TARGET_BALANCES_MINOR`; keep the
 * two in sync). Re-running the seed never re-funds.
 */

export const LAB_USERS = [
  {
    key: "victim",
    id: "trustpay_lab_victim",
    name: "Lab Victim",
    email: "lab-victim@trustpay.test",
    username: "labvictim",
    label: "victim",
    targetMinor: 1_000_000, // $10,000.00
  },
  {
    key: "accomplice",
    id: "trustpay_lab_accomplice",
    name: "Lab Accomplice",
    email: "lab-accomplice@trustpay.test",
    username: "labaccomplice",
    label: "accomplice",
    targetMinor: 200_000, // $2,000.00
  },
  {
    key: "merchant",
    id: "trustpay_lab_merchant",
    name: "Lab Merchant",
    email: "lab-merchant@trustpay.test",
    username: "labmerchant",
    label: "merchant",
    targetMinor: 500_000, // $5,000.00
  },
  {
    key: "buyer",
    id: "trustpay_lab_buyer",
    name: "Lab Buyer",
    email: "lab-buyer@trustpay.test",
    username: "labbuyer",
    label: "buyer",
    targetMinor: 500_000, // $5,000.00
  },
  {
    key: "seller",
    id: "trustpay_lab_seller",
    name: "Lab Seller",
    email: "lab-seller@trustpay.test",
    username: "labseller",
    label: "seller",
    targetMinor: 100_000, // $1,000.00
  },
] as const;

export const LAB_USER_IDS: readonly string[] = LAB_USERS.map((user) => user.id);

const BANK_ACCOUNT_NUMBER = "DE89 •••• 9090";

const TRUSTED_CONTACT_PAIRS: readonly (readonly [string, string])[] = [
  ["trustpay_lab_victim", "trustpay_lab_accomplice"],
  ["trustpay_lab_accomplice", "trustpay_lab_victim"],
  ["trustpay_lab_accomplice", "trustpay_lab_merchant"],
  ["trustpay_lab_merchant", "trustpay_lab_accomplice"],
  ["trustpay_lab_buyer", "trustpay_lab_merchant"],
  ["trustpay_lab_merchant", "trustpay_lab_buyer"],
  ["trustpay_lab_buyer", "trustpay_lab_seller"],
  ["trustpay_lab_seller", "trustpay_lab_buyer"],
];

export async function seedLab(ctx: SeedContext): Promise<Record<string, string>> {
  const { db } = ctx;
  const passwordHash = await hashSeedPassword("TrustPay123!");
  const ids: Record<string, string> = {};

  for (const labUser of LAB_USERS) {
    ids[labUser.key] = labUser.id;
    await db
      .insert(users)
      .values({
        id: labUser.id,
        name: labUser.name,
        email: labUser.email,
        emailVerified: true,
        role: "user",
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { name: labUser.name, emailVerified: true, role: "user" },
      });
    await db
      .insert(accounts)
      .values({
        id: `${labUser.id}_account`,
        accountId: labUser.id,
        providerId: "credential",
        userId: labUser.id,
        password: passwordHash,
      })
      .onConflictDoUpdate({
        target: [accounts.providerId, accounts.accountId],
        set: { password: passwordHash },
      });
    await db
      .insert(userProfiles)
      .values({
        userId: labUser.id,
        username: labUser.username,
        displayName: labUser.name,
        kycStatus: "verified",
        kycLevel: "basic",
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: { username: labUser.username, kycStatus: "verified" },
      });

    const existingWallets = await db
      .select()
      .from(wallets)
      .where(eq(wallets.ownerUserId, labUser.id));
    if (!existingWallets.some((w) => w.currency === "USD" && w.kind === "user")) {
      await db.insert(wallets).values({
        ownerUserId: labUser.id,
        kind: "user",
        label: `lab ${labUser.label} USD`,
        currency: "USD",
        balanceMinor: 0,
        heldMinor: 0,
        status: "active",
      });
    }
    if (!existingWallets.some((w) => w.currency === "USD" && w.kind === "lab")) {
      await db.insert(wallets).values({
        ownerUserId: labUser.id,
        kind: "lab",
        label: `lab sandbox ${labUser.label} USD`,
        currency: "USD",
        balanceMinor: 0,
        heldMinor: 0,
        status: "active",
      });
    }

    const [existingBank] = await db
      .select({ id: simulatedBankAccounts.id })
      .from(simulatedBankAccounts)
      .where(
        and(
          eq(simulatedBankAccounts.userId, labUser.id),
          eq(simulatedBankAccounts.accountNumberMasked, BANK_ACCOUNT_NUMBER),
          eq(simulatedBankAccounts.currency, "USD"),
        ),
      )
      .limit(1);
    if (!existingBank) {
      await db.insert(simulatedBankAccounts).values({
        userId: labUser.id,
        accountLabel: `Lab ${labUser.label} Test Bank USD`,
        accountNumberMasked: BANK_ACCOUNT_NUMBER,
        currency: "USD",
        status: "active",
        isDefault: true,
      });
    }
  }

  for (const [userId, contactUserId] of TRUSTED_CONTACT_PAIRS) {
    await db
      .insert(contacts)
      .values({ userId, contactUserId, label: "lab", isTrusted: true })
      .onConflictDoNothing({ target: [contacts.userId, contacts.contactUserId] });
  }

  // Fund operational lab wallets from the `lab_funding` system wallet.
  const [fundingWallet] = await db
    .select()
    .from(wallets)
    .where(
      and(
        eq(wallets.kind, "system"),
        eq(wallets.systemKind, "lab_funding"),
        eq(wallets.currency, "USD"),
      ),
    )
    .limit(1);
  if (fundingWallet) {
    for (const labUser of LAB_USERS) {
      const fundingKey = `seed:lab:funding:${labUser.key}:USD`;
      const [existingTx] = await db
        .select({ id: ledgerTransactions.id })
        .from(ledgerTransactions)
        .where(eq(ledgerTransactions.idempotencyKey, fundingKey))
        .limit(1);
      if (existingTx) continue;
      const [userWallet] = await db
        .select()
        .from(wallets)
        .where(
          and(
            eq(wallets.ownerUserId, labUser.id),
            eq(wallets.currency, "USD"),
            eq(wallets.kind, "user"),
          ),
        )
        .orderBy(wallets.createdAt)
        .limit(1);
      if (!userWallet) continue;
      const amountMinor = labUser.targetMinor - userWallet.balanceMinor;
      if (amountMinor <= 0) continue;
      await db.transaction(async (tx) => {
        const [posted] = await tx
          .insert(ledgerTransactions)
          .values({
            kind: "lab",
            currency: "USD",
            idempotencyKey: fundingKey,
            referenceType: "seed",
            referenceId: "lab",
            actorUserId: labUser.id,
            meta: { seed: "lab" },
          })
          .onConflictDoNothing({ target: ledgerTransactions.idempotencyKey })
          .returning();
        if (!posted) return;
        const [freshFunding] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.id, fundingWallet.id))
          .for("update");
        const [freshUser] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.id, userWallet.id))
          .for("update");
        if (!freshFunding || !freshUser) return;
        await tx.insert(ledgerEntries).values([
          {
            transactionId: posted.id,
            walletId: freshFunding.id,
            currency: "USD",
            amountMinor: -amountMinor,
            kind: "debit",
            sequence: 0,
            balanceAfterMinor: freshFunding.balanceMinor - amountMinor,
          },
          {
            transactionId: posted.id,
            walletId: freshUser.id,
            currency: "USD",
            amountMinor,
            kind: "credit",
            sequence: 1,
            balanceAfterMinor: freshUser.balanceMinor + amountMinor,
          },
        ]);
        const at = new Date();
        await tx
          .update(wallets)
          .set({ balanceMinor: freshFunding.balanceMinor - amountMinor, updatedAt: at })
          .where(eq(wallets.id, freshFunding.id));
        await tx
          .update(wallets)
          .set({ balanceMinor: freshUser.balanceMinor + amountMinor, updatedAt: at })
          .where(eq(wallets.id, freshUser.id));
        await tx.insert(auditLogs).values({
          actorUserId: labUser.id,
          action: "ledger.posted",
          entityType: "ledger_transaction",
          entityId: posted.id,
          currency: "USD",
          amountMinor: null,
          meta: { kind: "lab", idempotencyKey: fundingKey, seed: "lab" },
        });
      });
    }
  }

  return ids;
}
