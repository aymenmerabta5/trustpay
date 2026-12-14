import {
  bigint,
  boolean,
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
import { wallets } from "./ledger";

export const simulatedBankAccounts = pgTable(
  "simulated_bank_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").default("simulated_bank").notNull(),
    accountLabel: text("account_label").notNull(),
    accountNumberMasked: text("account_number_masked").notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    status: text("status").default("pending").notNull(),
    isDefault: boolean("is_default").default(false).notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sim_bank_accounts_user_idx").on(table.userId, table.status)],
);

export const walletTopups = pgTable(
  "wallet_topups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    walletId: uuid("wallet_id")
      .notNull()
      .references(() => wallets.id, { onDelete: "restrict" }),
    bankAccountId: uuid("bank_account_id").references(() => simulatedBankAccounts.id, {
      onDelete: "set null",
    }),
    currency: varchar("currency", { length: 3 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    feeMinor: bigint("fee_minor", { mode: "number" }).default(0).notNull(),
    status: text("status").default("pending").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    providerRef: text("provider_ref"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("wallet_topups_idempotency_uidx").on(table.idempotencyKey),
    index("wallet_topups_user_created_idx").on(table.userId, table.createdAt),
  ],
);

export const walletWithdrawals = pgTable(
  "wallet_withdrawals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    walletId: uuid("wallet_id")
      .notNull()
      .references(() => wallets.id, { onDelete: "restrict" }),
    bankAccountId: uuid("bank_account_id").references(() => simulatedBankAccounts.id, {
      onDelete: "set null",
    }),
    currency: varchar("currency", { length: 3 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    feeMinor: bigint("fee_minor", { mode: "number" }).default(0).notNull(),
    netMinor: bigint("net_minor", { mode: "number" }).notNull(),
    status: text("status").default("pending").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    providerRef: text("provider_ref"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("wallet_withdrawals_idempotency_uidx").on(table.idempotencyKey),
    index("wallet_withdrawals_user_created_idx").on(table.userId, table.createdAt),
  ],
);
