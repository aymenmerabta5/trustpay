import {
  bigint,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { ledgerTransactions, wallets } from "./ledger";

export const transfers = pgTable(
  "transfers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    senderUserId: text("sender_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    recipientUserId: text("recipient_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    recipientIdentifier: text("recipient_identifier"),
    walletFromId: uuid("wallet_from_id").references(() => wallets.id, { onDelete: "set null" }),
    walletToId: uuid("wallet_to_id").references(() => wallets.id, { onDelete: "set null" }),
    currency: varchar("currency", { length: 3 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    feeMinor: bigint("fee_minor", { mode: "number" }).default(0).notNull(),
    netMinor: bigint("net_minor", { mode: "number" }).notNull(),
    status: text("status").default("pending").notNull(),
    note: text("note"),
    idempotencyKey: text("idempotency_key").notNull(),
    ledgerTransactionId: uuid("ledger_transaction_id").references(() => ledgerTransactions.id, {
      onDelete: "set null",
    }),
    riskDecision: text("risk_decision"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("transfers_idempotency_uidx").on(table.idempotencyKey),
    index("transfers_sender_created_idx").on(table.senderUserId, table.createdAt),
    index("transfers_recipient_created_idx").on(table.recipientUserId, table.createdAt),
    index("transfers_status_idx").on(table.status),
  ],
);

export const paymentRequests = pgTable(
  "payment_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requesterUserId: text("requester_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    payerUserId: text("payer_user_id").references(() => users.id, { onDelete: "set null" }),
    payerIdentifier: text("payer_identifier"),
    currency: varchar("currency", { length: 3 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    feeMinor: bigint("fee_minor", { mode: "number" }).default(0).notNull(),
    note: text("note"),
    status: text("status").default("pending").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    paidTransferId: uuid("paid_transfer_id").references(() => transfers.id, {
      onDelete: "set null",
    }),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("payment_requests_idempotency_uidx").on(table.idempotencyKey),
    index("payment_requests_requester_idx").on(table.requesterUserId, table.status),
    index("payment_requests_payer_idx").on(table.payerUserId, table.status),
  ],
);
