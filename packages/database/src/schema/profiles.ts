import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

export const userProfiles = pgTable(
  "user_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    username: text("username"),
    displayName: text("display_name"),
    phone: text("phone"),
    locale: text("locale").default("en").notNull(),
    kycStatus: text("kyc_status").default("not_submitted").notNull(),
    kycLevel: text("kyc_level").default("none").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("user_profiles_username_uidx").on(table.username)],
);

export const kycDocuments = pgTable(
  "kyc_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    documentType: text("document_type").notNull(),
    status: text("status").default("pending").notNull(),
    storageObjectId: text("storage_object_id"),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    reviewedById: text("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
    reviewNote: text("review_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("kyc_documents_user_idx").on(table.userId, table.createdAt),
    index("kyc_documents_status_idx").on(table.status),
  ],
);

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    contactUserId: text("contact_user_id").references(() => users.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 255 }),
    phone: text("phone"),
    label: text("label").notNull().default(""),
    isTrusted: boolean("is_trusted").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("contacts_user_idx").on(table.userId),
    uniqueIndex("contacts_user_contact_uidx").on(table.userId, table.contactUserId),
  ],
);
