import "server-only";

import { and, eq, inArray, or } from "drizzle-orm";
import { db as defaultDb, disputes, merchants, wallets } from "@repo/database";
import { createNotificationServiceForRequest } from "../application/composition/notifications";
import type { LifecycleDirectoryPort, LifecycleNotifierPort } from "./ports";
import { OPEN_DISPUTE_STATUSES } from "./pure";

type Database = typeof defaultDb;

/** Default read-only Drizzle directory (merchants, disputes, system wallets). */
export function createDrizzleLifecycleDirectory(
  database: Database = defaultDb,
): LifecycleDirectoryPort {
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

    async getMerchant(merchantId) {
      const [row] = await database
        .select()
        .from(merchants)
        .where(eq(merchants.id, merchantId))
        .limit(1);
      if (!row) return null;
      return {
        id: row.id,
        ownerUserId: row.ownerUserId,
        payoutWalletId: row.payoutWalletId,
        currency: row.currency,
        feeBps: row.feeBps,
        feeFixedMinor: row.feeFixedMinor,
        status: row.status,
      };
    },

    async hasOpenDispute(input) {
      const conditions = [];
      if (input.transferId) conditions.push(eq(disputes.transferId, input.transferId));
      if (input.checkoutSessionId)
        conditions.push(eq(disputes.checkoutSessionId, input.checkoutSessionId));
      if (input.invoiceId) conditions.push(eq(disputes.invoiceId, input.invoiceId));
      if (conditions.length === 0) return false;
      const rows = await database
        .select({ id: disputes.id })
        .from(disputes)
        .where(and(or(...conditions), inArray(disputes.status, [...OPEN_DISPUTE_STATUSES])))
        .limit(1);
      return rows.length > 0;
    },
  };
}

/** Default notifier backed by the existing notifications service. */
export function createLifecycleNotifier(): LifecycleNotifierPort {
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
