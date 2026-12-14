import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  classifyContactIdentifier,
  isBlockedContactLabel,
  isReservedContactLabel,
  normalizeUsername,
  validateUsername,
} from "../src/profiles/pure";
import {
  canSubmitKycDocument,
  nextDocumentStatus,
  profileStatusAfterKycDecision,
} from "../src/profiles/pure";

// Pure rules run everywhere: `bun test packages/services/tests/profiles.test.ts`.
// The DB-gated suite loads `@repo/database` + the service lazily and
// self-skips when no local database is configured. Run it for real with:
//   bun --env-file=.env.local --conditions=react-server test packages/services/tests/profiles.test.ts

describe("username rules (pure)", () => {
  it("normalizes case, whitespace and a leading @", () => {
    expect(normalizeUsername("  @Alice_2 ")).toBe("alice_2");
    expect(normalizeUsername("BOB")).toBe("bob");
  });

  it("accepts well-formed usernames", () => {
    expect(validateUsername("alice")).toEqual({ ok: true, username: "alice" });
    expect(validateUsername("@bob_92")).toEqual({ ok: true, username: "bob_92" });
    expect(validateUsername("a1b")).toEqual({ ok: true, username: "a1b" });
  });

  it("rejects short, long, malformed and reserved usernames", () => {
    expect(validateUsername("ab")).toMatchObject({ ok: false, reason: "too_short" });
    expect(validateUsername("a".repeat(33))).toMatchObject({ ok: false, reason: "too_long" });
    expect(validateUsername("1alice")).toMatchObject({ ok: false, reason: "invalid_format" });
    expect(validateUsername("alice-1")).toMatchObject({ ok: false, reason: "invalid_format" });
    expect(validateUsername("alice_")).toMatchObject({ ok: false, reason: "invalid_format" });
    expect(validateUsername("admin")).toMatchObject({ ok: false, reason: "reserved" });
    expect(validateUsername("trustpay_support")).toMatchObject({ ok: false, reason: "reserved" });
    expect(validateUsername("officialbob")).toMatchObject({ ok: false, reason: "reserved" });
    expect(validateUsername("")).toMatchObject({ ok: false, reason: "empty" });
  });
});

describe("KYC state machine (pure)", () => {
  it("allows submission from not_submitted/pending/rejected only", () => {
    expect(canSubmitKycDocument("not_submitted")).toBe(true);
    expect(canSubmitKycDocument("pending")).toBe(true);
    expect(canSubmitKycDocument("rejected")).toBe(true);
    expect(canSubmitKycDocument("verified")).toBe(false);
  });

  it("only decides pending documents", () => {
    expect(nextDocumentStatus("pending", "approve")).toBe("approved");
    expect(nextDocumentStatus("pending", "reject")).toBe("rejected");
    expect(nextDocumentStatus("approved", "approve")).toBeNull();
    expect(nextDocumentStatus("rejected", "reject")).toBeNull();
  });

  it("rejects the profile only when no other document is pending", () => {
    expect(
      profileStatusAfterKycDecision({
        currentStatus: "pending",
        decision: "reject",
        hasOtherPendingDocuments: true,
      }),
    ).toBe("pending");
    expect(
      profileStatusAfterKycDecision({
        currentStatus: "pending",
        decision: "reject",
        hasOtherPendingDocuments: false,
      }),
    ).toBe("rejected");
    expect(
      profileStatusAfterKycDecision({
        currentStatus: "verified",
        decision: "reject",
        hasOtherPendingDocuments: false,
      }),
    ).toBe("verified");
    expect(
      profileStatusAfterKycDecision({
        currentStatus: "pending",
        decision: "approve",
        hasOtherPendingDocuments: false,
      }),
    ).toBe("verified");
  });
});

describe("contact helpers (pure)", () => {
  it("encodes blocked contacts behind the reserved label", () => {
    expect(isBlockedContactLabel("trustpay:blocked")).toBe(true);
    expect(isReservedContactLabel("trustpay:blocked")).toBe(true);
    expect(isReservedContactLabel("Family")).toBe(false);
  });

  it("classifies username, email and phone identifiers", () => {
    expect(classifyContactIdentifier("@Alice")).toEqual({ kind: "username", value: "alice" });
    expect(classifyContactIdentifier("Alice@Example.Test")).toEqual({
      kind: "email",
      value: "alice@example.test",
    });
    expect(classifyContactIdentifier("+1 555-010-2030")).toEqual({
      kind: "phone",
      value: "+15550102030",
    });
    expect(classifyContactIdentifier("bob_1")).toEqual({ kind: "username", value: "bob_1" });
  });
});

type DbModule = typeof import("@repo/database");
type ProfilesModule = typeof import("../src/profiles/service");
type ProfilesService = ReturnType<ProfilesModule["createProfilesService"]>;

let dbModule: DbModule | null = null;
let profilesModule: ProfilesModule | null = null;
let service: ProfilesService | null = null;

const RUN = `${Date.now()}`.slice(-8);
const ALICE = `a02_${RUN}_alice`;
const BOB = `a02_${RUN}_bob`;
const CAROL = `a02_${RUN}_carol`;
const ADMIN = `a02_${RUN}_admin`;
const TEST_USER_IDS = [ALICE, BOB, CAROL, ADMIN] as const;
const RACE_USERNAME = `race${RUN}`;
const SESSION_ID = `a02_${RUN}_session`;
let avatarObjectId: string | null = null;

async function expectCode(work: Promise<unknown>, code: string): Promise<void> {
  try {
    await work;
  } catch (error) {
    expect((error as { code?: unknown }).code).toBe(code);
    return;
  }
  throw new Error(`Expected rejection with code ${code}`);
}

beforeAll(async () => {
  try {
    dbModule = (await import("@repo/database")) as DbModule;
    profilesModule = (await import("../src/profiles/service")) as ProfilesModule;
    const { sql } = await import("drizzle-orm");
    await dbModule.db.execute(sql`select 1`);
    service = profilesModule.createProfilesService();
    const { users } = dbModule;
    for (const [id, name, role] of [
      [ALICE, "A02 Alice", "user"],
      [BOB, "A02 Bob", "user"],
      [CAROL, "A02 Carol", "user"],
      [ADMIN, "A02 Admin", "admin"],
    ] as const) {
      await dbModule.db
        .insert(users)
        .values({ id, name, email: `${id}@trustpay.test`, emailVerified: true, role })
        .onConflictDoNothing();
    }
    await service.setUsername(ALICE, "alice_two");
  } catch {
    dbModule = null;
    profilesModule = null;
    service = null;
  }
});

afterAll(async () => {
  if (!dbModule) return;
  const {
    auditLogs,
    contacts,
    kycDocuments,
    sessions,
    storedObjects,
    userProfiles,
    users,
  } = dbModule;
  const { inArray } = await import("drizzle-orm");
  await dbModule.db.delete(contacts).where(inArray(contacts.userId, [...TEST_USER_IDS]));
  await dbModule.db.delete(kycDocuments).where(inArray(kycDocuments.userId, [...TEST_USER_IDS]));
  await dbModule.db.delete(storedObjects).where(inArray(storedObjects.ownerId, [...TEST_USER_IDS]));
  await dbModule.db.delete(sessions).where(inArray(sessions.userId, [...TEST_USER_IDS]));
  await dbModule.db.delete(userProfiles).where(inArray(userProfiles.userId, [...TEST_USER_IDS]));
  await dbModule.db.delete(auditLogs).where(inArray(auditLogs.actorUserId, [...TEST_USER_IDS]));
  await dbModule.db.delete(users).where(inArray(users.id, [...TEST_USER_IDS]));
});

describe("profiles DB behavior (local dev database)", () => {
  it("enforces username uniqueness under a race and blocks reserved names", async () => {
    if (!service) return; // self-skip: no local database configured
    await expectCode(service.setUsername(BOB, "admin"), "PROFILE_USERNAME_RESERVED");
    await expectCode(service.setUsername(BOB, "ab"), "PROFILE_USERNAME_INVALID");

    const outcomes = await Promise.allSettled([
      service.setUsername(ALICE, RACE_USERNAME),
      service.setUsername(BOB, RACE_USERNAME),
    ]);
    const fulfilled = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason.code).toBe("PROFILE_USERNAME_TAKEN");

    const check = await service.checkUsername(`@${RACE_USERNAME.toUpperCase()}`);
    expect(check).toEqual({ username: RACE_USERNAME, available: false });
    const publicProfile = await service.getByUsername(RACE_USERNAME);
    expect(publicProfile?.userId).toBeTruthy();
    // Restore alice's canonical test username for later cases.
    await service.setUsername(ALICE, "alice_two");
  });

  it("drives the KYC state machine end to end", async () => {
    if (!service) return;
    await expectCode(
      service.submitKycDocument(BOB, {
        documentType: "passport",
        fileName: "notes.txt",
        mimeType: "text/plain",
      }),
      "PROFILE_KYC_DOCUMENT_INVALID",
    );

    const bobDoc = await service.submitKycDocument(BOB, {
      documentType: "passport",
      fileName: "bob-passport.pdf",
      mimeType: "application/pdf",
    });
    expect(bobDoc.status).toBe("pending");
    expect((await service.getKycStatus(BOB)).kycStatus).toBe("pending");

    const approved = await service.approveKycDocument(ADMIN, bobDoc.id);
    expect(approved.status).toBe("approved");
    expect(await service.getKycStatus(BOB)).toEqual({
      kycStatus: "verified",
      kycLevel: "basic",
    });
    await expectCode(
      service.approveKycDocument(ADMIN, bobDoc.id),
      "PROFILE_KYC_INVALID_TRANSITION",
    );
    await expectCode(
      service.submitKycDocument(BOB, {
        documentType: "selfie",
        fileName: "bob-selfie.png",
        mimeType: "image/png",
      }),
      "PROFILE_KYC_ALREADY_VERIFIED",
    );

    const carolDoc1 = await service.submitKycDocument(CAROL, {
      documentType: "id_card",
      fileName: "carol-id.png",
      mimeType: "image/png",
    });
    const carolDoc2 = await service.submitKycDocument(CAROL, {
      documentType: "proof_of_address",
      fileName: "carol-address.pdf",
      mimeType: "application/pdf",
    });
    const rejected1 = await service.rejectKycDocument(ADMIN, carolDoc1.id, "blurry scan");
    expect(rejected1.status).toBe("rejected");
    expect(rejected1.reviewNote).toBe("blurry scan");
    // One document is still pending, so the profile stays pending.
    expect((await service.getKycStatus(CAROL)).kycStatus).toBe("pending");

    await service.rejectKycDocument(ADMIN, carolDoc2.id);
    expect((await service.getKycStatus(CAROL)).kycStatus).toBe("rejected");

    const resubmitted = await service.submitKycDocument(CAROL, {
      documentType: "id_card",
      fileName: "carol-id-2.png",
      mimeType: "image/png",
    });
    expect(resubmitted.status).toBe("pending");
    expect((await service.getKycStatus(CAROL)).kycStatus).toBe("pending");
  });

  it("isolates contact ownership and applies the block effect", async () => {
    if (!service) return;
    const aliceContact = await service.createContact(BOB, {
      identifier: "@alice_two",
      label: "Alice",
      isTrusted: true,
    });
    expect(aliceContact.contactUserId).toBe(ALICE);
    expect(aliceContact.isBlocked).toBe(false);

    const carolContact = await service.createContact(BOB, {
      identifier: `${CAROL}@trustpay.test`,
      label: "Carol",
    });
    expect(carolContact.contactUserId).toBe(CAROL);

    await expectCode(
      service.createContact(BOB, { identifier: BOB }),
      "PROFILE_CONTACT_SELF",
    );
    await expectCode(
      service.createContact(BOB, { identifier: "@alice_two" }),
      "PROFILE_CONTACT_EXISTS",
    );

    // Ownership isolation: alice cannot touch bob's contact rows.
    await expectCode(
      service.updateContact(ALICE, aliceContact.id, { label: "Hijacked" }),
      "PROFILE_CONTACT_NOT_FOUND",
    );
    await expectCode(
      service.removeContact(ALICE, aliceContact.id),
      "PROFILE_CONTACT_NOT_FOUND",
    );

    const blocked = await service.blockContact(BOB, CAROL);
    expect(blocked.isBlocked).toBe(true);
    expect(await service.isBlocked(BOB, CAROL)).toBe(true);
    expect(await service.isBlockedEitherWay(CAROL, BOB)).toBe(true);
    await expectCode(
      service.updateContact(BOB, blocked.id, { label: "Carol again" }),
      "PROFILE_CONTACT_BLOCKED",
    );
    const recentsWhileBlocked = await service.listRecentContacts(BOB, 10);
    expect(recentsWhileBlocked.map((contact) => contact.contactUserId)).not.toContain(CAROL);

    const unblocked = await service.unblockContact(BOB, CAROL);
    expect(unblocked.isBlocked).toBe(false);
    expect(await service.isBlocked(BOB, CAROL)).toBe(false);

    // Recency: touching carol moves her ahead of alice.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(await service.touchContact(BOB, CAROL)).toBe(true);
    const recents = await service.listRecentContacts(BOB, 10);
    expect(recents[0]?.contactUserId).toBe(CAROL);

    const removed = await service.removeContact(BOB, carolContact.id);
    expect(removed).toEqual({ removed: true });
  });

  it("reports security-center data and verifies avatar storage ownership", async () => {
    if (!service || !dbModule) return;
    const { sessions, storedObjects } = dbModule;
    await dbModule.db.insert(sessions).values({
      id: SESSION_ID,
      token: `a02-token-${RUN}`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      ipAddress: "203.0.113.9",
      userAgent: "A02TestAgent/1.0",
      userId: BOB,
    });
    const security = await service.getSecurityCenter(BOB, SESSION_ID);
    expect(security.twoFactorEnabled).toBe(false);
    expect(security.sessions).toHaveLength(1);
    expect(security.sessions[0]).toMatchObject({
      id: SESSION_ID,
      ipAddress: "203.0.113.9",
      isCurrent: true,
    });

    const bogusId = "00000000-0000-4000-8000-000000000001";
    await expectCode(
      service.updateMyProfile(BOB, { avatarStorageObjectId: bogusId }),
      "PROFILE_STORAGE_OBJECT_INVALID",
    );

    const [object] = await dbModule.db
      .insert(storedObjects)
      .values({
        ownerId: BOB,
        storageKey: `a02-avatar-${RUN}`,
        status: "ready",
        mimeType: "image/png",
        byteSize: 128,
        originalName: "avatar.png",
      })
      .returning({ id: storedObjects.id });
    avatarObjectId = object!.id;
    const updated = await service.updateMyProfile(BOB, {
      avatarStorageObjectId: avatarObjectId,
      displayName: "Bob Benali",
    });
    expect(updated.avatarStorageObjectId).toBe(avatarObjectId);
    expect(updated.displayName).toBe("Bob Benali");

    const cleared = await service.updateMyProfile(BOB, { avatarStorageObjectId: null });
    expect(cleared.avatarStorageObjectId).toBeNull();
  });
});
