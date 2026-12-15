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
import { ledgerTransactions, wallets } from "./ledger";

export const merchants = pgTable(
  "merchants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    businessName: text("business_name").notNull(),
    slug: text("slug").notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    currency: varchar("currency", { length: 3 }).default("DZD").notNull(),
    status: text("status").default("pending").notNull(),
    feeBps: integer("fee_bps").default(290).notNull(),
    feeFixedMinor: bigint("fee_fixed_minor", { mode: "number" }).default(30).notNull(),
    payoutWalletId: uuid("payout_wallet_id").references(() => wallets.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("merchants_slug_uidx").on(table.slug),
    index("merchants_status_idx").on(table.status),
  ],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    merchantId: uuid("merchant_id")
      .notNull()
      .references(() => merchants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    sku: text("sku"),
    currency: varchar("currency", { length: 3 }).notNull(),
    priceMinor: bigint("price_minor", { mode: "number" }).notNull(),
    status: text("status").default("active").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("products_merchant_idx").on(table.merchantId, table.status),
    uniqueIndex("products_merchant_sku_uidx").on(table.merchantId, table.sku),
  ],
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    merchantId: uuid("merchant_id")
      .notNull()
      .references(() => merchants.id, { onDelete: "cascade" }),
    payerUserId: text("payer_user_id").references(() => users.id, { onDelete: "set null" }),
    payerEmail: varchar("payer_email", { length: 255 }),
    number: text("number").notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    feeMinor: bigint("fee_minor", { mode: "number" }).default(0).notNull(),
    netMinor: bigint("net_minor", { mode: "number" }).notNull(),
    taxMinor: bigint("tax_minor", { mode: "number" }).default(0).notNull(),
    status: text("status").default("draft").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    ledgerTransactionId: uuid("ledger_transaction_id").references(() => ledgerTransactions.id, {
      onDelete: "set null",
    }),
    idempotencyKey: text("idempotency_key"),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("invoices_merchant_number_uidx").on(table.merchantId, table.number),
    uniqueIndex("invoices_idempotency_uidx").on(table.idempotencyKey),
    index("invoices_merchant_status_idx").on(table.merchantId, table.status),
  ],
);
