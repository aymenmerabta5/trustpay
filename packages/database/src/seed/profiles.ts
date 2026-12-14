import { and, eq } from "drizzle-orm";
import { contacts, kycDocuments, userProfiles, users } from "../schema/index";
import type { SeedContext } from "./index";

const SEED_USERNAMES: Readonly<Record<string, string>> = {
  trustpay_admin: "admin",
  trustpay_alice: "alice",
  trustpay_bob: "bob",
  trustpay_merchant: "meridian",
  trustpay_attacker: "mallory",
};

async function userIdByEmail(
  ctx: SeedContext,
  email: string,
): Promise<{ id: string; email: string; name: string } | null> {
  const [user] = await ctx.db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return user ?? null;
}

/**
 * A02 seed additions (idempotent): demo contacts between the base personas
 * and KYC documents matching the base profile statuses (alice verified,
 * attacker pending). Base personas/profiles/wallets come from `base.ts`.
 */
export async function seedProfiles(ctx: SeedContext): Promise<void> {
  const { db } = ctx;
  const lookedUp = new Map<string, { id: string; email: string; name: string }>();
  for (const email of [
    "admin@trustpay.test",
    "alice@trustpay.test",
    "bob@trustpay.test",
    "merchant@trustpay.test",
    "attacker@trustpay.test",
  ]) {
    const user = await userIdByEmail(ctx, email);
    if (user) lookedUp.set(email, user);
  }
  if (lookedUp.size === 0) return;

  // Ensure a profile row exists for every seeded persona (base usually did).
  for (const user of lookedUp.values()) {
    const username = SEED_USERNAMES[user.id];
    const [existing] = await db
      .select({ id: userProfiles.id, username: userProfiles.username })
      .from(userProfiles)
      .where(eq(userProfiles.userId, user.id))
      .limit(1);
    if (!existing) {
      await db
        .insert(userProfiles)
        .values({ userId: user.id, username, displayName: user.name })
        .onConflictDoNothing({ target: userProfiles.userId });
    } else if (!existing.username && username) {
      await db
        .update(userProfiles)
        .set({ username, updatedAt: ctx.now() })
        .where(eq(userProfiles.id, existing.id));
    }
  }

  const alice = lookedUp.get("alice@trustpay.test");
  const bob = lookedUp.get("bob@trustpay.test");
  const merchant = lookedUp.get("merchant@trustpay.test");
  const attacker = lookedUp.get("attacker@trustpay.test");
  const admin = lookedUp.get("admin@trustpay.test");

  const demoContacts: Array<{
    userId: string;
    contactUserId: string;
    email: string;
    label: string;
    isTrusted: boolean;
  }> = [];
  if (bob && alice) {
    demoContacts.push({
      userId: bob.id,
      contactUserId: alice.id,
      email: alice.email,
      label: "Alice",
      isTrusted: true,
    });
  }
  if (alice && bob) {
    demoContacts.push({
      userId: alice.id,
      contactUserId: bob.id,
      email: bob.email,
      label: "Bob",
      isTrusted: true,
    });
  }
  if (merchant && alice) {
    demoContacts.push({
      userId: merchant.id,
      contactUserId: alice.id,
      email: alice.email,
      label: "Alice (customer)",
      isTrusted: false,
    });
  }
  for (const contact of demoContacts) {
    await db
      .insert(contacts)
      .values(contact)
      .onConflictDoNothing({ target: [contacts.userId, contacts.contactUserId] });
  }

  async function ensureKycDocument(input: {
    userId: string;
    documentType: string;
    status: string;
    fileName: string;
    mimeType: string;
    reviewedById: string | null;
  }): Promise<void> {
    const [profile] = await db
      .select({ id: userProfiles.id })
      .from(userProfiles)
      .where(eq(userProfiles.userId, input.userId))
      .limit(1);
    if (!profile) return;
    const [existing] = await db
      .select({ id: kycDocuments.id })
      .from(kycDocuments)
      .where(
        and(eq(kycDocuments.userId, input.userId), eq(kycDocuments.fileName, input.fileName)),
      )
      .limit(1);
    if (existing) return;
    await db.insert(kycDocuments).values({
      userId: input.userId,
      profileId: profile.id,
      documentType: input.documentType,
      status: input.status,
      fileName: input.fileName,
      mimeType: input.mimeType,
      reviewedById: input.reviewedById,
    });
  }

  if (alice) {
    await ensureKycDocument({
      userId: alice.id,
      documentType: "passport",
      status: "approved",
      fileName: "alice-passport.pdf",
      mimeType: "application/pdf",
      reviewedById: admin?.id ?? null,
    });
    await db
      .update(userProfiles)
      .set({ kycStatus: "verified", kycLevel: "basic", updatedAt: ctx.now() })
      .where(eq(userProfiles.userId, alice.id));
  }
  if (attacker) {
    await ensureKycDocument({
      userId: attacker.id,
      documentType: "id_card",
      status: "pending",
      fileName: "mallory-id.png",
      mimeType: "image/png",
      reviewedById: null,
    });
    await db
      .update(userProfiles)
      .set({ kycStatus: "pending", kycLevel: "none", updatedAt: ctx.now() })
      .where(eq(userProfiles.userId, attacker.id));
  }
}
