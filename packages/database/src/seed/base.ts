import { eq } from "drizzle-orm";
import { accounts, userProfiles, users, wallets } from "../schema/index";
import type { SeedContext } from "./index";

export const SEED_PASSWORD = "TrustPay123!";

export const SEED_USERS = [
  {
    key: "admin",
    name: "TrustPay Admin",
    email: "admin@trustpay.test",
    role: "admin",
    username: "admin",
    kycStatus: "verified",
  },
  {
    key: "alice",
    name: "Alice Adam",
    email: "alice@trustpay.test",
    role: "user",
    username: "alice",
    kycStatus: "verified",
  },
  {
    key: "bob",
    name: "Bob Benali",
    email: "bob@trustpay.test",
    role: "user",
    username: "bob",
    kycStatus: "verified",
  },
  {
    key: "merchant",
    name: "Meridian Store",
    email: "merchant@trustpay.test",
    role: "user",
    username: "meridian",
    kycStatus: "verified",
  },
  {
    key: "attacker",
    name: "Mallory",
    email: "attacker@trustpay.test",
    role: "user",
    username: "mallory",
    kycStatus: "pending",
  },
] as const;

/**
 * Demo wallet currencies. DZD is the main currency and stays first because
 * the QR fraud detector, its cost matrix and the C1 demo are DZD-native; USD
 * and EUR keep the multi-currency platform visible.
 */
export const SEED_CURRENCIES = ["DZD", "USD", "EUR"] as const;
export const SYSTEM_WALLET_KINDS = ["clearing", "fee_revenue", "escrow", "lab_funding"] as const;

/**
 * Better Auth-compatible password hashing. Preferred path is
 * `hashPassword` from `better-auth/crypto` (the same scrypt
 * `hash:salt` format Better Auth verifies at login; round-trip verified
 * with `verifyPassword`). Falls back to Node scrypt with the same
 * output shape when the package cannot be resolved from this workspace.
 */
export async function hashSeedPassword(password: string): Promise<string> {
  try {
    // Non-literal specifier: `@repo/database` does not depend on
    // `better-auth` directly, so a static import would not typecheck.
    const specifier: string = "better-auth/crypto";
    const cryptoModule = (await import(specifier)) as {
      hashPassword: (value: string) => Promise<string>;
    };
    return await cryptoModule.hashPassword(password);
  } catch {
    const { randomBytes, scrypt } = await import("node:crypto");
    const { promisify } = await import("node:util");
    const scryptAsync = promisify(scrypt) as (
      password: string,
      salt: string,
      keylen: number,
      options: { N: number; r: number; p: number; maxmem: number },
    ) => Promise<Buffer>;
    // Mirror @better-auth/utils password.node exactly: hex-string salt,
    // NFKC-normalized password, scrypt N=16384 r=16 p=1 dkLen=64,
    // stored as `saltHex:derivedKeyHex`. Verified vs verifyPassword.
    const N = 16384;
    const r = 16;
    const salt = randomBytes(16).toString("hex");
    const derived = await scryptAsync(password.normalize("NFKC"), salt, 64, {
      N,
      r,
      p: 1,
      maxmem: 128 * N * r * 2,
    });
    return `${salt}:${derived.toString("hex")}`;
  }
}

export async function seedBase(ctx: SeedContext): Promise<Record<string, string>> {
  const { db } = ctx;
  const passwordHash = await hashSeedPassword(SEED_PASSWORD);
  const ids: Record<string, string> = {};

  for (const seedUser of SEED_USERS) {
    const userId = `trustpay_${seedUser.key}`;
    ids[seedUser.key] = userId;
    await db
      .insert(users)
      .values({
        id: userId,
        name: seedUser.name,
        email: seedUser.email,
        emailVerified: true,
        role: seedUser.role,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { name: seedUser.name, emailVerified: true, role: seedUser.role },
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
        username: seedUser.username,
        displayName: seedUser.name,
        kycStatus: seedUser.kycStatus,
        kycLevel: seedUser.kycStatus === "verified" ? "basic" : "none",
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: { username: seedUser.username, kycStatus: seedUser.kycStatus },
      });

    for (const currency of SEED_CURRENCIES) {
      const existing = await db
        .select({ id: wallets.id })
        .from(wallets)
        .where(eq(wallets.ownerUserId, userId))
        .limit(10);
      void existing;
      const all = await db.select().from(wallets).where(eq(wallets.ownerUserId, userId));
      if (!all.some((wallet) => wallet.currency === currency && wallet.kind === "user")) {
        await db.insert(wallets).values({
          ownerUserId: userId,
          kind: "user",
          label: `${seedUser.key} ${currency}`,
          currency,
          balanceMinor: 0,
          heldMinor: 0,
          status: "active",
        });
      }
    }
  }

  for (const currency of SEED_CURRENCIES) {
    for (const systemKind of SYSTEM_WALLET_KINDS) {
      const all = await db.select().from(wallets).where(eq(wallets.currency, currency));
      if (!all.some((wallet) => wallet.kind === "system" && wallet.systemKind === systemKind)) {
        await db.insert(wallets).values({
          ownerUserId: null,
          kind: "system",
          systemKind,
          label: `${systemKind} ${currency}`,
          currency,
          balanceMinor: 0,
          heldMinor: 0,
          status: "active",
        });
      }
    }
    // Lab sandbox wallets for the attacker and a victim persona.
    for (const key of ["alice", "attacker"] as const) {
      const ownerUserId = ids[key]!;
      const all = await db.select().from(wallets).where(eq(wallets.ownerUserId, ownerUserId));
      if (!all.some((wallet) => wallet.currency === currency && wallet.kind === "lab")) {
        await db.insert(wallets).values({
          ownerUserId,
          kind: "lab",
          label: `lab ${key} ${currency}`,
          currency,
          balanceMinor: 0,
          heldMinor: 0,
          status: "active",
        });
      }
    }
  }

  return ids;
}
