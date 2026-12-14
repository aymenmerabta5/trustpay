import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { checkoutSessions, db as defaultDb, storedObjects, users, wallets } from "@repo/database";
import { createNotificationServiceForRequest } from "../application/composition/notifications";
import { createDeveloperService } from "../developer/service";
import type { PaymentDomainEvent } from "../developer/contracts";
import type {
  CheckoutSessionSnapshot,
  MerchantDirectoryPort,
  MerchantNotifierPort,
  MerchantPaymentEventPort,
} from "./ports";

type Database = typeof defaultDb;

/**
 * Default read-only Drizzle directory. System-wallet and user lookups
 * mirror the transfers directory; checkout sessions are read (never
 * written) for invoice tying; storage keys resolve logo/image presence
 * because the frozen merchant schemas have no image columns.
 */
export function createDrizzleMerchantDirectory(
  database: Database = defaultDb,
): MerchantDirectoryPort {
  return {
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

    async getCheckoutSession(sessionId): Promise<CheckoutSessionSnapshot | null> {
      const [row] = await database
        .select({
          id: checkoutSessions.id,
          merchantId: checkoutSessions.merchantId,
          currency: checkoutSessions.currency,
          amountMinor: checkoutSessions.amountMinor,
          feeMinor: checkoutSessions.feeMinor,
          netMinor: checkoutSessions.netMinor,
          status: checkoutSessions.status,
        })
        .from(checkoutSessions)
        .where(eq(checkoutSessions.id, sessionId))
        .limit(1);
      return row ?? null;
    },

    async findUserByEmail(email) {
      const normalized = email.trim().toLowerCase();
      const [user] = await database
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(sql`lower(${users.email}) = ${normalized}`)
        .limit(1);
      return user ? { userId: user.id, email: user.email } : null;
    },

    async userExists(userId) {
      const [user] = await database
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return user !== undefined;
    },

    async isUserBlocked(userId) {
      const [user] = await database
        .select({ banned: users.banned })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return user?.banned === true;
    },

    async hasOwnedStorageObject(ownerUserId, storageKey) {
      const [row] = await database
        .select({ id: storedObjects.id })
        .from(storedObjects)
        .where(
          and(
            eq(storedObjects.ownerId, ownerUserId),
            eq(storedObjects.storageKey, storageKey),
            eq(storedObjects.status, "ready"),
          ),
        )
        .limit(1);
      return row !== undefined;
    },

    async findLatestStorageKey(ownerUserId, prefix) {
      const [row] = await database
        .select({ storageKey: storedObjects.storageKey })
        .from(storedObjects)
        .where(
          and(
            eq(storedObjects.ownerId, ownerUserId),
            eq(storedObjects.status, "ready"),
            sql`${storedObjects.storageKey} like ${`${prefix}%`}`,
          ),
        )
        .orderBy(desc(storedObjects.createdAt), desc(storedObjects.id))
        .limit(1);
      return row?.storageKey ?? null;
    },
  };
}

/** Default notifier backed by the existing notifications service. */
export function createMerchantNotifier(): MerchantNotifierPort {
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

/**
 * Default developer fan-out (A11): after money commits, publish the
 * domain event so subscribed webhook endpoints, inbox notifications,
 * and transactional email fire. Best-effort — the service swallows
 * failures, so this adapter stays a thin pass-through.
 */
export function createMerchantPaymentEventPublisher(): MerchantPaymentEventPort {
  return {
    async publish(event: PaymentDomainEvent) {
      const developer = createDeveloperService();
      await developer.publishPaymentEvent(event);
    },
  };
}
