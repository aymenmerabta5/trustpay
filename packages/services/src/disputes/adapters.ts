import "server-only";

import { and, eq } from "drizzle-orm";
import { db as defaultDb, merchants, wallets } from "@repo/database";
import { createNotificationServiceForRequest } from "../application/composition/notifications";
import type { DisputeDirectoryPort, DisputeNotifierPort } from "./ports";

type Database = typeof defaultDb;

/** Default read-only Drizzle directory over system wallets and merchants. */
export function createDrizzleDisputeDirectory(
  database: Database = defaultDb,
): DisputeDirectoryPort {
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

    async getWalletSystemKind(walletId) {
      const [wallet] = await database
        .select({ systemKind: wallets.systemKind })
        .from(wallets)
        .where(eq(wallets.id, walletId))
        .limit(1);
      return wallet?.systemKind ?? null;
    },

    async getMerchantOwnerId(merchantId) {
      const [merchant] = await database
        .select({ ownerUserId: merchants.ownerUserId })
        .from(merchants)
        .where(eq(merchants.id, merchantId))
        .limit(1);
      return merchant?.ownerUserId ?? null;
    },

    async getMerchantPayoutWalletId(merchantId) {
      const [merchant] = await database
        .select({ payoutWalletId: merchants.payoutWalletId })
        .from(merchants)
        .where(eq(merchants.id, merchantId))
        .limit(1);
      return merchant?.payoutWalletId ?? null;
    },

    async listMerchantIdsForOwner(ownerUserId) {
      const rows = await database
        .select({ id: merchants.id })
        .from(merchants)
        .where(eq(merchants.ownerUserId, ownerUserId));
      return rows.map((row) => row.id);
    },
  };
}

/** Default notifier backed by the existing notifications service. */
export function createDisputeNotifier(): DisputeNotifierPort {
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
