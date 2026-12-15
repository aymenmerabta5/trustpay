import { eq } from "drizzle-orm";
import { accounts, simulatedBankAccounts, userProfiles, users, wallets } from "../schema/index";
import { SEED_PASSWORD, hashSeedPassword } from "./base";
import type { SeedContext } from "./index";

interface ClientSeed {
  key: string;
  name: string;
  email: string;
  username: string;
  /** Monthly income in DZD (major units); stored as minor units (centimes). */
  incomeDzd: number;
  /** Monthly spending in DZD (major units); stored as minor units (centimes). */
  monthlySpendDzd: number;
}

export const SEED_CLIENTS: readonly ClientSeed[] = [
  {
    key: "client_01",
    name: "Yacine Boumediene",
    email: "client01@trustpay.test",
    username: "yacine",
    incomeDzd: 125_000,
    monthlySpendDzd: 50_000,
  },
  {
    key: "client_02",
    name: "Amina Belkacem",
    email: "client02@trustpay.test",
    username: "amina",
    incomeDzd: 62_500,
    monthlySpendDzd: 70_000,
  },
  {
    key: "client_03",
    name: "Karim Haddad",
    email: "client03@trustpay.test",
    username: "karim",
    incomeDzd: 85_000,
    monthlySpendDzd: 140_000,
  },
  {
    key: "client_04",
    name: "Lila Mansouri",
    email: "client04@trustpay.test",
    username: "lila",
    incomeDzd: 38_000,
    monthlySpendDzd: 38_000,
  },
  {
    key: "client_05",
    name: "Sofiane Boudiaf",
    email: "client05@trustpay.test",
    username: "sofiane",
    incomeDzd: 150_000,
    monthlySpendDzd: 260_000,
  },
  {
    key: "client_06",
    name: "Nadia Chaoui",
    email: "client06@trustpay.test",
    username: "nadia",
    incomeDzd: 55_000,
    monthlySpendDzd: 65_000,
  },
  {
    key: "client_07",
    name: "Mehdi Zerrouki",
    email: "client07@trustpay.test",
    username: "mehdi",
    incomeDzd: 72_000,
    monthlySpendDzd: 70_000,
  },
  {
    key: "client_08",
    name: "Ines Benhamou",
    email: "client08@trustpay.test",
    username: "ines",
    incomeDzd: 95_000,
    monthlySpendDzd: 100_000,
  },
  {
    key: "client_09",
    name: "Rachid Ouali",
    email: "client09@trustpay.test",
    username: "rachid",
    incomeDzd: 48_000,
    monthlySpendDzd: 90_000,
  },
  {
    key: "client_10",
    name: "Samira Khelifi",
    email: "client10@trustpay.test",
    username: "samira",
    incomeDzd: 110_000,
    monthlySpendDzd: 40_000,
  },
  {
    key: "client_11",
    name: "Walid Benali",
    email: "client11@trustpay.test",
    username: "walid",
    incomeDzd: 65_000,
    monthlySpendDzd: 78_000,
  },
  {
    key: "client_12",
    name: "Yasmine Saidi",
    email: "client12@trustpay.test",
    username: "yasmine",
    incomeDzd: 42_000,
    monthlySpendDzd: 42_000,
  },
  {
    key: "client_13",
    name: "Adel Merabet",
    email: "client13@trustpay.test",
    username: "adel",
    incomeDzd: 135_000,
    monthlySpendDzd: 300_000,
  },
  {
    key: "client_14",
    name: "Kahina Lounis",
    email: "client14@trustpay.test",
    username: "kahina",
    incomeDzd: 58_000,
    monthlySpendDzd: 62_000,
  },
  {
    key: "client_15",
    name: "Bilal Tebbal",
    email: "client15@trustpay.test",
    username: "bilal",
    incomeDzd: 78_000,
    monthlySpendDzd: 75_000,
  },
  {
    key: "client_16",
    name: "Meriem Guerroudj",
    email: "client16@trustpay.test",
    username: "meriem",
    incomeDzd: 88_000,
    monthlySpendDzd: 150_000,
  },
  {
    key: "client_17",
    name: "Hicham Ferhat",
    email: "client17@trustpay.test",
    username: "hicham",
    incomeDzd: 52_000,
    monthlySpendDzd: 56_000,
  },
  {
    key: "client_18",
    name: "Djamila Brahimi",
    email: "client18@trustpay.test",
    username: "djamila",
    incomeDzd: 98_000,
    monthlySpendDzd: 97_000,
  },
  {
    key: "client_19",
    name: "Anis Cherif",
    email: "client19@trustpay.test",
    username: "anis",
    incomeDzd: 70_000,
    monthlySpendDzd: 130_000,
  },
  {
    key: "client_20",
    name: "Rania Meziane",
    email: "client20@trustpay.test",
    username: "rania",
    incomeDzd: 45_000,
    monthlySpendDzd: 47_000,
  },
];

/**
 * Seeds 20 DZD client accounts (idempotent): users with declared income and
 * monthly spending, credential login, profile, DZD wallet and a simulated DZD
 * bank account.
 */
export async function seedClients(ctx: SeedContext): Promise<void> {
  const { db } = ctx;
  const passwordHash = await hashSeedPassword(SEED_PASSWORD);

  for (const [index, client] of SEED_CLIENTS.entries()) {
    const userId = `trustpay_${client.key}`;
    const incomeMinor = client.incomeDzd * 100;
    const monthlySpendMinor = client.monthlySpendDzd * 100;

    await db
      .insert(users)
      .values({
        id: userId,
        name: client.name,
        email: client.email,
        emailVerified: true,
        role: "user",
        incomeMinor,
        monthlySpendMinor,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: {
          name: client.name,
          emailVerified: true,
          role: "user",
          incomeMinor,
          monthlySpendMinor,
        },
      });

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
        username: client.username,
        displayName: client.name,
        kycStatus: "verified",
        kycLevel: "basic",
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          username: client.username,
          displayName: client.name,
          kycStatus: "verified",
          kycLevel: "basic",
        },
      });

    const existingWallets = await db.select().from(wallets).where(eq(wallets.ownerUserId, userId));
    if (!existingWallets.some((wallet) => wallet.currency === "DZD" && wallet.kind === "user")) {
      await db.insert(wallets).values({
        ownerUserId: userId,
        kind: "user",
        label: `${client.username} DZD`,
        currency: "DZD",
        balanceMinor: 0,
        heldMinor: 0,
        status: "active",
      });
    }

    const [existingBank] = await db
      .select({ id: simulatedBankAccounts.id })
      .from(simulatedBankAccounts)
      .where(eq(simulatedBankAccounts.userId, userId))
      .limit(1);
    if (!existingBank) {
      await db.insert(simulatedBankAccounts).values({
        userId,
        accountLabel: `${client.username} DZD`,
        accountNumberMasked: `DZ•• •••• ${String(index + 1).padStart(4, "0")}`,
        currency: "DZD",
        status: "active",
        isDefault: true,
      });
    }
  }

  console.log(`[seed] ${SEED_CLIENTS.length} DZD clients ready`);
}

if (import.meta.main) {
  (async () => {
    const { db, pool } = await import("../index");
    try {
      await seedClients({ db, now: () => new Date() });
    } finally {
      await pool.end();
    }
  })().catch((error: unknown) => {
    console.error("[seed] clients failed:", error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
