import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { checkoutSessions } from "./checkout";
import { ledgerTransactions } from "./ledger";
import { invoices, merchants, products } from "./merchant";
import { transfers } from "./payments";

export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    transferId: uuid("transfer_id").references(() => transfers.id, { onDelete: "set null" }),
    checkoutSessionId: uuid("checkout_session_id").references(() => checkoutSessions.id, {
      onDelete: "set null",
    }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    merchantId: uuid("merchant_id").references(() => merchants.id, { onDelete: "set null" }),
    requesterUserId: text("requester_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    currency: varchar("currency", { length: 3 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    feeReversalMinor: bigint("fee_reversal_minor", { mode: "number" }).default(0).notNull(),
    status: text("status").default("requested").notNull(),
    reason: text("reason"),
    idempotencyKey: text("idempotency_key").notNull(),
    ledgerTransactionId: uuid("ledger_transaction_id").references(() => ledgerTransactions.id, {
      onDelete: "set null",
    }),
    reviewedById: text("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("refunds_idempotency_uidx").on(table.idempotencyKey),
    index("refunds_requester_idx").on(table.requesterUserId, table.status),
    index("refunds_merchant_idx").on(table.merchantId, table.status),
  ],
);

export const recurringPayments = pgTable(
  "recurring_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    payerUserId: text("payer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    merchantId: uuid("merchant_id")
      .notNull()
      .references(() => merchants.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    currency: varchar("currency", { length: 3 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    feeMinor: bigint("fee_minor", { mode: "number" }).default(0).notNull(),
    feeBpsSnapshot: integer("fee_bps_snapshot"),
    interval: text("interval").notNull(),
    status: text("status").default("active").notNull(),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    endAt: timestamp("end_at", { withTimezone: true }),
    idempotencyKey: text("idempotency_key").notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("recurring_payments_idempotency_uidx").on(table.idempotencyKey),
    index("recurring_payer_status_idx").on(table.payerUserId, table.status),
    index("recurring_next_run_idx").on(table.nextRunAt),
  ],
);
