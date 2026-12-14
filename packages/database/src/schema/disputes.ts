import {
  bigint,
  index,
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
import { invoices, merchants } from "./merchant";
import { transfers } from "./payments";

export const disputes = pgTable(
  "disputes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    transferId: uuid("transfer_id").references(() => transfers.id, { onDelete: "set null" }),
    checkoutSessionId: uuid("checkout_session_id").references(() => checkoutSessions.id, {
      onDelete: "set null",
    }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    merchantId: uuid("merchant_id").references(() => merchants.id, { onDelete: "set null" }),
    openedByUserId: text("opened_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    againstUserId: text("against_user_id").references(() => users.id, { onDelete: "set null" }),
    currency: varchar("currency", { length: 3 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    reasonCode: text("reason_code").notNull(),
    status: text("status").default("open").notNull(),
    resolution: text("resolution"),
    resolutionNote: text("resolution_note"),
    decidedById: text("decided_by_id").references(() => users.id, { onDelete: "set null" }),
    idempotencyKey: text("idempotency_key"),
    ledgerTransactionId: uuid("ledger_transaction_id").references(() => ledgerTransactions.id, {
      onDelete: "set null",
    }),
    dueAt: timestamp("due_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("disputes_idempotency_uidx").on(table.idempotencyKey),
    index("disputes_opener_status_idx").on(table.openedByUserId, table.status),
    index("disputes_merchant_status_idx").on(table.merchantId, table.status),
  ],
);

export const disputeEvents = pgTable(
  "dispute_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    disputeId: uuid("dispute_id")
      .notNull()
      .references(() => disputes.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorKind: text("actor_kind").notNull(),
    eventType: text("event_type").notNull(),
    body: text("body").notNull(),
    evidenceUrl: text("evidence_url"),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("dispute_events_dispute_created_idx").on(table.disputeId, table.createdAt)],
);
