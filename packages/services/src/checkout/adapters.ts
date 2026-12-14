import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { db as defaultDb, merchants, users, wallets } from "@repo/database";
import { createDeveloperService } from "../developer/index";
import { createNotificationServiceForRequest } from "../application/composition/notifications";
import type { CheckoutDirectoryPort, CheckoutEventPort, CheckoutNotifierPort } from "./ports";
import type { MerchantFeeRecord } from "./contracts";
import { isUuidLike } from "./pure";

type Database = typeof defaultDb;

function toMerchantRecord(row: typeof merchants.$inferSelect): MerchantFeeRecord {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    businessName: row.businessName,
    slug: row.slug,
    email: row.email,
    currency: row.currency,
    status: row.status,
    feeBps: row.feeBps,
    feeFixedMinor: row.feeFixedMinor,
    payoutWalletId: row.payoutWalletId,
  };
}

/**
 * Default read-only Drizzle directory. Merchant resolution accepts a
 * merchant uuid or its slug (case-insensitive); the uuid guard prevents
 * Postgres type errors on tampered identifiers.
 */
export function createDrizzleCheckoutDirectory(
  database: Database = defaultDb,
): CheckoutDirectoryPort {
  return {
    async resolveMerchant(identifier) {
      const value = identifier.trim();
      if (!value) return null;
      if (isUuidLike(value)) {
        const [row] = await database
          .select()
          .from(merchants)
          .where(eq(merchants.id, value))
          .limit(1);
        return row ? toMerchantRecord(row) : null;
      }
      const [row] = await database
        .select()
        .from(merchants)
        .where(sql`lower(${merchants.slug}) = ${value.toLowerCase()}`)
        .limit(1);
      return row ? toMerchantRecord(row) : null;
    },

    async findMerchantByOwner(userId) {
      const [row] = await database
        .select()
        .from(merchants)
        .where(eq(merchants.ownerUserId, userId))
        .limit(1);
      return row ? toMerchantRecord(row) : null;
    },

    async findSystemWalletId(systemKind, currency) {
      const [wallet] = await database
        .select({ id: wallets.id })
        .from(wallets)
        .where(
          and(
            eq(wallets.kind, "system"),
            eq(wallets.systemKind, systemKind),
            eq(wallets.currency, currency),
          ),
        )
        .limit(1);
      return wallet?.id ?? null;
    },

    async isUserBlocked(userId) {
      const [user] = await database
        .select({ banned: users.banned })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return user?.banned === true;
    },

    async resolveUserEmail(userId) {
      const [user] = await database
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return user?.email ?? null;
    },
  };
}

/** Default notifier backed by the existing notifications service. */
export function createCheckoutNotifier(): CheckoutNotifierPort {
  return {
    async publishToUser(input) {
      const notifications = createNotificationServiceForRequest();
      await notifications.publish(
        { userId: input.userId },
        {
          kind: input.kind,
          title: input.title,
          body: input.body,
          ...(input.href ? { href: input.href } : {}),
          data: input.data ?? {},
        },
      );
    },
  };
}

/** Default event fan-out backed by the A11 developer service. */
export function createCheckoutEventPublisher(): CheckoutEventPort {
  return {
    async publishPaymentEvent(event) {
      const developer = createDeveloperService();
      await developer.publishPaymentEvent(event);
    },
  };
}
