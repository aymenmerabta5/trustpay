import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { db as defaultDb, merchants, users, wallets } from "@repo/database";
import { createDeveloperService } from "../developer/index";
import { createNotificationServiceForRequest } from "../application/composition/notifications";
import { createRiskService } from "../risk/service";
import { createFraudService } from "../risk/fraud-service";
import type {
  CheckoutChallengePort,
  CheckoutDirectoryPort,
  CheckoutEventPort,
  CheckoutFraudPort,
  CheckoutNotifierPort,
} from "./ports";
import type { MerchantFeeRecord } from "./contracts";
import { CheckoutError } from "./errors";
import { isUuidLike } from "./pure";

type Database = typeof defaultDb;

function toMerchantRecord(row: typeof merchants.$inferSelect): MerchantFeeRecord {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    businessName: row.businessName,
    slug: row.slug,
    email: row.email,
    currency: row.currency,
    status: row.status,
    feeBps: row.feeBps,
    feeFixedMinor: row.feeFixedMinor,
    payoutWalletId: row.payoutWalletId,
  };
}

/**
 * Default read-only Drizzle directory. Merchant resolution accepts a
 * merchant uuid or its slug (case-insensitive); the uuid guard prevents
 * Postgres type errors on tampered identifiers.
 */
export function createDrizzleCheckoutDirectory(
  database: Database = defaultDb,
): CheckoutDirectoryPort {
  return {
    async resolveMerchant(identifier) {
      const value = identifier.trim();
      if (!value) return null;
      if (isUuidLike(value)) {
        const [row] = await database
          .select()
          .from(merchants)
          .where(eq(merchants.id, value))
          .limit(1);
        return row ? toMerchantRecord(row) : null;
      }
      const [row] = await database
        .select()
        .from(merchants)
        .where(sql`lower(${merchants.slug}) = ${value.toLowerCase()}`)
        .limit(1);
      return row ? toMerchantRecord(row) : null;
    },

    async findMerchantByOwner(userId) {
      const [row] = await database
        .select()
        .from(merchants)
        .where(eq(merchants.ownerUserId, userId))
        .limit(1);
      return row ? toMerchantRecord(row) : null;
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

    async isUserBlocked(userId) {
      const [user] = await database
        .select({ banned: users.banned })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return user?.banned === true;
    },

    async resolveUserEmail(userId) {
      const [user] = await database
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return user?.email ?? null;
    },
  };
}

/** Default notifier backed by the existing notifications service. */
export function createCheckoutNotifier(): CheckoutNotifierPort {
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

/** Default event fan-out backed by the A11 developer service. */
export function createCheckoutEventPublisher(): CheckoutEventPort {
  return {
    async publishPaymentEvent(event) {
      const developer = createDeveloperService();
      await developer.publishPaymentEvent(event);
    },
  };
}

/**
 * Server-owned step-up challenge backed by the risk challenge service
 * (`risk_events` + hashed OTP in `verifications`). Issuing is idempotent per
 * session; verification checks that the challenge payload is bound to this
 * checkout session BEFORE the OTP is consumed, then consumes it exactly once.
 */
export function createRiskCheckoutChallengePort(): CheckoutChallengePort {
  const risk = createRiskService();
  return {
    async issue(input) {
      const created = await risk.createChallengeIntent(
        { userId: input.actor.userId, role: input.actor.role },
        {
          request: {
            action: "checkout",
            actorUserId: input.actor.userId,
            currency: input.currency,
            amountMinor: input.amountMinor,
            ...(input.ipAddress ? { ipAddress: input.ipAddress } : {}),
            ...(input.userAgent ? { userAgent: input.userAgent } : {}),
            meta: { checkoutSessionId: input.sessionId, stepUpAction: input.action },
          },
          payload: {
            type: "payment",
            subjectType: "checkout_session",
            subjectId: input.sessionId,
            referenceType: "checkout_session",
            referenceId: input.sessionId,
          },
          idempotencyKey: `checkout-challenge:${input.sessionId}`,
        },
      );
      return {
        challengeId: created.challengeId,
        expiresAt: created.expiresAt ?? new Date(Date.now() + 10 * 60_000),
        otpCode: created.otpCode,
      };
    },
    async verify(input) {
      const actor = { userId: input.actor.userId, role: input.actor.role };
      const intent = await risk.getChallengeIntent(actor, input.challengeId);
      const boundSession = intent.payload["subjectId"];
      if (boundSession !== input.sessionId) {
        throw new CheckoutError(
          "CHECKOUT_CHALLENGE_INVALID",
          "This challenge does not belong to this checkout session",
        );
      }
      if (intent.status === "consumed") {
        // Idempotent replay of an already-verified challenge for the same
        // session: no second OTP is consumed and no money moves twice.
        return { challengeId: input.challengeId, verified: true };
      }
      if (intent.status !== "pending") {
        throw new CheckoutError(
          "CHECKOUT_CHALLENGE_INVALID",
          "The verification challenge is no longer valid",
        );
      }
      if (!/^\d{6}$/.test(input.code.trim())) {
        throw new CheckoutError("CHECKOUT_CHALLENGE_INVALID", "A 6-digit code is required");
      }
      const result = await risk.verifyChallenge(actor, {
        challengeId: input.challengeId,
        code: input.code,
      });
      if (!result.verified) {
        throw new CheckoutError("CHECKOUT_CHALLENGE_INVALID", "The verification code is invalid");
      }
      return { challengeId: input.challengeId, verified: true };
    },
  };
}

/**
 * QR fraud detector for the customer payment path. Entity ids are all
 * server-derived: the payment subject is the checkout session, the merchant is
 * the session merchant, and the QR identity is the merchant-presented code.
 * Velocity is always loaded from the database inside the detector.
 */
export function createCheckoutFraudPort(): CheckoutFraudPort {
  const fraud = createFraudService();
  return {
    async assess(input) {
      const result = await fraud.scorePayment(
        { userId: input.actor.userId, role: input.actor.role },
        {
          amountMinor: input.amountMinor,
          currency: input.currency,
          channel: "internet",
          subjectId: input.subjectId,
          merchantId: input.merchantId,
          payerUserId: input.actor.userId,
          ...(input.ipAddress ? { ipAddress: input.ipAddress } : {}),
          ...(input.userAgent ? { userAgent: input.userAgent } : {}),
          ...(input.deviceId ? { deviceId: input.deviceId } : {}),
          ...(input.qrId ? { qrId: input.qrId } : {}),
        },
      );
      return {
        assessmentId: result.assessmentId,
        decision: result.decision,
        action: result.action,
        challengeIntent: result.challengeIntent
          ? {
              kind: result.challengeIntent.kind,
              action: result.challengeIntent.action,
              reason: result.challengeIntent.reason,
            }
          : null,
        reasonCodes: result.reasonCodes.map((reason) => reason.code),
      };
    },
  };
}
