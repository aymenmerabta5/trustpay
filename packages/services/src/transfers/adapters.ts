import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { contacts, db as defaultDb, userProfiles, users, wallets } from "@repo/database";
import { createNotificationServiceForRequest } from "../application/composition/notifications";
import { normalizeRecipientIdentifier } from "./pure";
import type { ResolvedRecipient, TransferDirectoryPort, TransferNotifierPort } from "./ports";

type Database = typeof defaultDb;

/**
 * Default read-only Drizzle directory. Resolution order: `@username`
 * against `user_profiles.username`, email against `users.email`, phone
 * against `user_profiles.phone` then the sender's contacts, and finally a
 * raw user id. All case-insensitive where applicable.
 */
export function createDrizzleTransferDirectory(
  database: Database = defaultDb,
): TransferDirectoryPort {
  async function toResolved(userId: string): Promise<ResolvedRecipient | null> {
    const [user] = await database
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user) return null;
    const [profile] = await database
      .select({ username: userProfiles.username, displayName: userProfiles.displayName })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    return {
      userId: user.id,
      username: profile?.username ?? null,
      displayName: profile?.displayName ?? user.name,
      email: user.email,
    };
  }

  return {
    async resolveRecipient(identifier, senderUserId) {
      const normalized = normalizeRecipientIdentifier(identifier);
      if (normalized.kind === "username") {
        const [profile] = await database
          .select({ userId: userProfiles.userId })
          .from(userProfiles)
          .where(sql`lower(${userProfiles.username}) = ${normalized.value}`)
          .limit(1);
        return profile?.userId ? await toResolved(profile.userId) : null;
      }
      if (normalized.kind === "email") {
        const [user] = await database
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.email}) = ${normalized.value}`)
          .limit(1);
        if (user) return await toResolved(user.id);
        // Fall through to contacts carrying the email.
        const [contact] = await database
          .select({ contactUserId: contacts.contactUserId })
          .from(contacts)
          .where(and(eq(contacts.userId, senderUserId), eq(contacts.email, normalized.value)))
          .limit(1);
        return contact?.contactUserId ? await toResolved(contact.contactUserId) : null;
      }
      if (normalized.kind === "phone") {
        const [profile] = await database
          .select({ userId: userProfiles.userId })
          .from(userProfiles)
          .where(eq(userProfiles.phone, normalized.value))
          .limit(1);
        if (profile) return await toResolved(profile.userId);
        const [contact] = await database
          .select({ contactUserId: contacts.contactUserId })
          .from(contacts)
          .where(and(eq(contacts.userId, senderUserId), eq(contacts.phone, normalized.value)))
          .limit(1);
        return contact?.contactUserId ? await toResolved(contact.contactUserId) : null;
      }
      // Raw user id.
      return await toResolved(normalized.value);
    },

    async isUserBlocked(userId) {
      const [user] = await database
        .select({ banned: users.banned })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return user?.banned === true;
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
  };
}

/** Default notifier backed by the existing notifications service. */
export function createTransferNotifier(): TransferNotifierPort {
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
