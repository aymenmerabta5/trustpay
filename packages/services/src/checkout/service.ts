import "server-only";

import { randomUUID } from "node:crypto";
import { and, desc, eq, or, sql } from "drizzle-orm";
import { checkoutSessions, db as defaultDb, invoices, paymentLinks } from "@repo/database";
import { isLedgerError, type AuditPort, type RiskPort } from "../ledger/index";
import {
  parseEmvCoPayload,
  validateQrPayload,
  type MerchantRegistryEntry,
  type QrValidationResult,
} from "../risk/qr/qr-integrity";
import {
  createLedgerServiceForRequest,
  createRiskPortForRequest,
} from "../application/composition/ledger";
import { createSafetyService } from "../safety/service";
import {
  createCheckoutEventPublisher,
  createCheckoutFraudPort,
  createCheckoutNotifier,
  createDrizzleCheckoutDirectory,
  createRiskCheckoutChallengePort,
} from "./adapters";
import type {
  CheckoutActor,
  CheckoutInvoiceRecord,
  CheckoutQrInput,
  CheckoutSessionRecord,
  CreateCheckoutSessionInput,
  CreatePaymentLinkInput,
  MerchantFeeRecord,
  Page,
  PayCheckoutResult,
  PayCheckoutSessionInput,
  PaymentLinkRecord,
  QrVerificationRecord,
  UpdatePaymentLinkInput,
  VerifyCheckoutQrInput,
  VerifyCheckoutQrResult,
} from "./contracts";
import { CheckoutError, isCheckoutError } from "./errors";
import type {
  CheckoutChallengePort,
  CheckoutDirectoryPort,
  CheckoutEventPort,
  CheckoutFraudPort,
  CheckoutLedgerPort,
  CheckoutNotifierPort,
  CheckoutSafetyPort,
} from "./ports";
import {
  CHECKOUT_DEFAULT_SESSION_EXPIRY_MINUTES,
  assertPositiveAmountMinor,
  computeCheckoutFee,
  encodeLinkSlug,
  invoiceNumberForSession,
  isUuidLike,
  normalizeCurrencyCode,
  normalizeGuestEmail,
  normalizeSlugBase,
  parseCheckoutToken,
  parseLinkSlugMode,
  combineCheckoutGate,
} from "./pure";

export interface CheckoutServiceDependencies {
  database?: typeof defaultDb;
  ledger?: CheckoutLedgerPort;
  risk?: RiskPort;
  audit?: AuditPort;
  directory?: CheckoutDirectoryPort;
  notifier?: CheckoutNotifierPort;
  events?: CheckoutEventPort;
  safety?: CheckoutSafetyPort;
  challenge?: CheckoutChallengePort;
  fraud?: CheckoutFraudPort;
  now?: () => Date;
}

type LinkRow = typeof paymentLinks.$inferSelect;
type SessionRow = typeof checkoutSessions.$inferSelect;
type InvoiceRow = typeof invoices.$inferSelect;

const LINK_STATUSES = ["active", "inactive", "archived"] as const;
const MERCHANT_BLOCKED_STATUSES = ["suspended", "banned", "inactive", "archived", "disabled"];
const DZD = "DZD";
const MAX_QR_PAYLOAD_LENGTH = 1024;

function isAdmin(actor: CheckoutActor | null): boolean {
  return actor?.role === "admin" || actor?.role === "superAdmin";
}

/** Registry status for a merchant row: only an active merchant is verified. */
function qrRegistryStatus(status: string): MerchantRegistryEntry["status"] {
  const normalized = status.trim().toLowerCase();
  if (normalized === "active") return "verified";
  if (normalized === "suspended" || MERCHANT_BLOCKED_STATUSES.includes(normalized)) {
    return "suspended";
  }
  return "unknown";
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/** Reads the QR verification snapshot persisted on a checkout session's meta. */
function qrVerificationFromMeta(meta: Record<string, unknown>): QrVerificationRecord | null {
  const value = meta.qrVerification;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return {
    merchantName: typeof record.merchantName === "string" ? record.merchantName : null,
    merchantTrusted: record.merchantTrusted === true,
    isDynamic: record.isDynamic === true,
    boundAmountDzd: typeof record.boundAmountDzd === "number" ? record.boundAmountDzd : null,
    currency: typeof record.currency === "string" ? record.currency : null,
    hardRejects: stringList(record.hardRejects),
    warnings: stringList(record.warnings),
    reasonCodes: stringList(record.reasonCodes),
  };
}

function metaString(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function toLinkRecord(row: LinkRow, merchant: MerchantFeeRecord | null): PaymentLinkRecord {
  return {
    id: row.id,
    merchantId: row.merchantId,
    merchantSlug: merchant?.slug ?? null,
    merchantName: merchant?.businessName ?? null,
    createdByUserId: row.createdByUserId,
    slug: row.slug,
    token: row.slug,
    title: row.title,
    description: row.description,
    currency: row.currency,
    amountMinor: row.amountMinor,
    status: row.status,
    oneTime: parseLinkSlugMode(row.slug).oneTime,
    successUrl: row.successUrl,
    cancelUrl: row.cancelUrl,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toSessionRecord(
  row: SessionRow,
  merchant: MerchantFeeRecord | null,
): CheckoutSessionRecord {
  const riskDecision = metaString(row.meta, "riskDecision");
  return {
    id: row.id,
    paymentLinkId: row.paymentLinkId,
    merchantId: row.merchantId,
    merchantSlug: merchant?.slug ?? metaString(row.meta, "merchantSlug"),
    payerUserId: row.payerUserId,
    currency: row.currency,
    amountMinor: row.amountMinor,
    feeMinor: row.feeMinor,
    netMinor: row.netMinor,
    status: row.status,
    expiresAt: row.expiresAt,
    paidAt: row.paidAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ledgerTransactionId: row.ledgerTransactionId,
    transferId: row.transferId,
    invoiceId: metaString(row.meta, "invoiceId"),
    guestEmail: metaString(row.meta, "payerEmail"),
    riskDecision,
    holdId: metaString(row.meta, "holdId"),
    challengeId: metaString(row.meta, "challengeId"),
    challengeRequired: row.status === "pending" && riskDecision === "challenge",
    qrVerification: qrVerificationFromMeta(row.meta),
  };
}

function toInvoiceRecord(
  row: InvoiceRow,
  merchant: MerchantFeeRecord | null,
): CheckoutInvoiceRecord {
  return {
    id: row.id,
    merchantId: row.merchantId,
    merchantSlug: merchant?.slug ?? null,
    payerUserId: row.payerUserId,
    payerEmail: row.payerEmail,
    number: row.number,
    currency: row.currency,
    amountMinor: row.amountMinor,
    feeMinor: row.feeMinor,
    netMinor: row.netMinor,
    taxMinor: row.taxMinor,
    status: row.status,
    dueAt: row.dueAt,
    paidAt: row.paidAt,
    ledgerTransactionId: row.ledgerTransactionId,
    checkoutSessionId: metaString(row.meta, "checkoutSessionId"),
    createdAt: row.createdAt,
  };
}

export function createCheckoutService(deps: CheckoutServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const ledger: CheckoutLedgerPort = deps.ledger ?? createLedgerServiceForRequest();
  const risk: RiskPort = deps.risk ?? createRiskPortForRequest();
  const audit: AuditPort = deps.audit ?? ledger;
  const directory: CheckoutDirectoryPort =
    deps.directory ?? createDrizzleCheckoutDirectory(database);
  const notifier: CheckoutNotifierPort = deps.notifier ?? createCheckoutNotifier();
  const events: CheckoutEventPort = deps.events ?? createCheckoutEventPublisher();
  const safety: CheckoutSafetyPort | null = deps.safety ?? null;
  const challenge: CheckoutChallengePort | null = deps.challenge ?? null;
  const fraud: CheckoutFraudPort | null = deps.fraud ?? null;
  const now = deps.now ?? (() => new Date());

  async function persist<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isCheckoutError(error) || isLedgerError(error)) throw error;
      throw new CheckoutError(
        "CHECKOUT_PERSISTENCE_FAILED",
        "The checkout operation could not be committed",
        { cause: error },
      );
    }
  }

  function mapLedgerError(error: unknown): never {
    if (isCheckoutError(error)) throw error;
    if (isLedgerError(error)) {
      if (error.code === "LEDGER_INSUFFICIENT_FUNDS") {
        throw new CheckoutError("CHECKOUT_INSUFFICIENT_FUNDS", "Insufficient available balance", {
          cause: error,
        });
      }
      if (error.code === "LEDGER_WALLET_NOT_FOUND") {
        throw new CheckoutError("CHECKOUT_WALLET_NOT_FOUND", "Wallet was not found", {
          cause: error,
        });
      }
    }
    throw error;
  }

  async function recordAudit(entry: Parameters<AuditPort["record"]>[0]): Promise<void> {
    try {
      await audit.record(entry);
    } catch {
      // Domain audit is best-effort; the ledger writes its own audit rows.
    }
  }

  async function notify(
    input: Parameters<CheckoutNotifierPort["publishToUser"]>[0],
  ): Promise<void> {
    try {
      await notifier.publishToUser(input);
    } catch {
      // Notifications must never fail money movement.
    }
  }

  async function publishEvent(
    event: Parameters<CheckoutEventPort["publishPaymentEvent"]>[0],
  ): Promise<void> {
    try {
      await events.publishPaymentEvent(event);
    } catch {
      // Webhook/email fan-out is best-effort after commit.
    }
  }

  function requireActor(actor: CheckoutActor | null): CheckoutActor {
    if (!actor?.userId?.trim()) {
      throw new CheckoutError("CHECKOUT_FORBIDDEN", "Authentication is required");
    }
    return actor;
  }

  function assertMerchantUsable(merchant: MerchantFeeRecord): void {
    if (MERCHANT_BLOCKED_STATUSES.includes(merchant.status.toLowerCase())) {
      throw new CheckoutError("CHECKOUT_MERCHANT_INACTIVE", "Merchant cannot accept payments");
    }
  }

  // ---- QR verification ----------------------------------------------------

  /**
   * Registry entry for the merchant reference carried by the QR. The payload
   * reference is kept as `merchantId` (that is what the validator matches) and
   * the canonical row id is separate, so an alias can never shadow the
   * payment request's merchant.
   */
  async function qrRegistryFor(reference: string | null): Promise<{
    registry: MerchantRegistryEntry[];
    entry: MerchantRegistryEntry | null;
  }> {
    const value = reference?.trim();
    if (!value) return { registry: [], entry: null };
    const merchant = await directory.resolveMerchant(value);
    if (!merchant) return { registry: [], entry: null };
    const entry: MerchantRegistryEntry = {
      merchantId: value,
      canonicalMerchantId: merchant.id,
      displayName: merchant.businessName,
      status: qrRegistryStatus(merchant.status),
      trusted: merchant.status.toLowerCase() === "active",
    };
    return { registry: [entry], entry };
  }

  /**
   * Validates a scanned/pasted payload against the server-side payment request
   * amount, currency and merchant, and returns a customer-safe snapshot.
   * Never trusts the payload's merchant name or amount for display.
   */
  async function inspectCheckoutQr(input: {
    qr: CheckoutQrInput;
    amountMinor: number;
    currency: string;
    merchant: MerchantFeeRecord;
  }): Promise<{ verification: QrVerificationRecord; validation: QrValidationResult | null }> {
    const payload = input.qr.qrPayload?.trim() ?? "";
    if (!payload) {
      throw new CheckoutError("CHECKOUT_QR_INVALID", "QR payload is required");
    }
    if (payload.length > MAX_QR_PAYLOAD_LENGTH) {
      throw new CheckoutError("CHECKOUT_QR_INVALID", "QR payload is too long");
    }
    const currency = input.currency.trim().toUpperCase();
    const trusted = input.merchant.status.toLowerCase() === "active";
    if (currency !== DZD) {
      // The QR validator is DZD-only (EMVCo currency 012). Never reinterpret a
      // USD/EUR checkout amount as DZD: refuse the QR explicitly.
      return {
        verification: {
          merchantName: input.merchant.businessName,
          merchantTrusted: trusted,
          isDynamic: false,
          boundAmountDzd: null,
          currency,
          hardRejects: ["unsupported_currency"],
          warnings: [],
          reasonCodes: ["RC_QR_UNSUPPORTED_CURRENCY"],
        },
        validation: null,
      };
    }

    const parsed = parseEmvCoPayload(payload);
    const { registry, entry } = await qrRegistryFor(parsed.merchantId);
    const expectedMerchantName = input.qr.printedMerchantName?.trim()
      ? input.qr.printedMerchantName.trim()
      : input.merchant.businessName;
    const validation = validateQrPayload({
      payload,
      expectedAmountDzd: input.amountMinor / 100,
      expectedMerchantName,
      expectedMerchantId: input.merchant.id,
      merchantNameConfirmed: input.qr.merchantNameConfirmed === true,
      registry,
      source: input.qr.qrSource ?? "camera",
    });
    const verification: QrVerificationRecord = {
      merchantName: validation.displayMerchantName,
      merchantTrusted: entry?.trusted ?? trusted,
      isDynamic: validation.isDynamic,
      boundAmountDzd: validation.boundAmountDzd,
      currency: validation.currency,
      hardRejects: [...validation.hardRejects],
      warnings: [...validation.warnings],
      reasonCodes: validation.reasonCodes.map((reason) => reason.code),
    };
    return { verification, validation };
  }

  /** Maps a rejected QR snapshot to the most specific checkout error. */
  function assertQrAccepted(verification: QrVerificationRecord): void {
    if (verification.hardRejects.length === 0) return;
    const meta = {
      hardRejects: verification.hardRejects,
      warnings: verification.warnings,
      reasonCodes: verification.reasonCodes,
    };
    if (verification.hardRejects.includes("merchant_name_mismatch")) {
      throw new CheckoutError(
        "CHECKOUT_QR_CONFIRMATION_REQUIRED",
        "The merchant name on the QR code does not match; confirm it explicitly to continue",
        { meta },
      );
    }
    if (
      verification.hardRejects.some((code) =>
        ["unknown_merchant", "suspended_merchant", "merchant_mismatch"].includes(code),
      )
    ) {
      throw new CheckoutError(
        "CHECKOUT_QR_MERCHANT_MISMATCH",
        "The QR code does not belong to a verified merchant for this payment",
        { meta },
      );
    }
    if (verification.hardRejects.includes("unsupported_currency")) {
      throw new CheckoutError(
        "CHECKOUT_QR_UNSUPPORTED_CURRENCY",
        "The QR code currency is not supported; TrustPay QR payments settle in DZD",
        { meta },
      );
    }
    throw new CheckoutError("CHECKOUT_QR_INVALID", "The QR code could not be verified", { meta });
  }

  function qrReasons(validation: QrValidationResult | null) {
    return validation ? [...validation.reasonCodes] : [];
  }

  async function findLinkRowById(id: string): Promise<LinkRow | null> {
    if (!isUuidLike(id)) return null;
    const [row] = await database
      .select()
      .from(paymentLinks)
      .where(eq(paymentLinks.id, id))
      .limit(1);
    return row ?? null;
  }

  async function findLinkRowBySlug(slug: string): Promise<LinkRow | null> {
    const [row] = await database
      .select()
      .from(paymentLinks)
      .where(eq(paymentLinks.slug, slug.toLowerCase()))
      .limit(1);
    return row ?? null;
  }

  async function findLinkRow(identifier: string): Promise<LinkRow | null> {
    const token = parseCheckoutToken(identifier) ?? identifier.trim();
    if (isUuidLike(token)) {
      const byId = await findLinkRowById(token);
      if (byId) return byId;
    }
    return await findLinkRowBySlug(token);
  }

  async function findSessionRow(sessionId: string): Promise<SessionRow | null> {
    if (!isUuidLike(sessionId.trim())) return null;
    const [row] = await database
      .select()
      .from(checkoutSessions)
      .where(eq(checkoutSessions.id, sessionId.trim()))
      .limit(1);
    return row ?? null;
  }

  async function findSessionByIdempotencyKey(key: string): Promise<SessionRow | null> {
    const [row] = await database
      .select()
      .from(checkoutSessions)
      .where(eq(checkoutSessions.idempotencyKey, key))
      .limit(1);
    return row ?? null;
  }

  async function expireSessionIfNeeded(row: SessionRow): Promise<SessionRow> {
    if (row.status !== "pending" || row.expiresAt.getTime() > now().getTime()) return row;
    const [updated] = await database
      .update(checkoutSessions)
      .set({ status: "expired", updatedAt: now() })
      .where(and(eq(checkoutSessions.id, row.id), eq(checkoutSessions.status, "pending")))
      .returning();
    if (!updated) return row;
    await recordAudit({
      actorUserId: updated.payerUserId,
      action: "checkout_session.expired",
      entityType: "checkout_session",
      entityId: updated.id,
      currency: updated.currency,
      amountMinor: updated.amountMinor,
      meta: { merchantId: updated.merchantId },
    });
    return updated;
  }

  function parseCursor(cursor: string | undefined): Date | null {
    if (!cursor) return null;
    const date = new Date(cursor);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function clampLimit(limit: number | undefined): number {
    return Math.min(Math.max(limit ?? 20, 1), 100);
  }

  function pageMeta<T>(
    rows: T[],
    limit: number,
    createdAtOf: (row: T) => Date,
  ): {
    page: T[];
    nextCursor: string | null;
  } {
    const page = rows.slice(0, limit);
    return {
      page,
      nextCursor:
        rows.length > limit && page.length > 0
          ? page[page.length - 1] !== undefined
            ? createdAtOf(page[page.length - 1]!).toISOString()
            : null
          : null,
    };
  }

  async function resolveLinkMerchant(row: LinkRow): Promise<MerchantFeeRecord | null> {
    return await directory.resolveMerchant(row.merchantId);
  }

  function assertLinkAccessible(
    actor: CheckoutActor | null,
    row: LinkRow,
    identifier: string,
  ): void {
    if (actor) return; // Any authenticated holder may view a shareable link.
    // Anonymous viewers must present the slug token, not a bare link id.
    const token = parseCheckoutToken(identifier) ?? identifier.trim();
    if (token.toLowerCase() !== row.slug.toLowerCase()) {
      throw new CheckoutError("CHECKOUT_FORBIDDEN", "Payment link belongs to another user");
    }
  }

  function assertLinkOwner(
    actor: CheckoutActor,
    row: LinkRow,
    merchant: MerchantFeeRecord | null,
  ): void {
    if (isAdmin(actor)) return;
    if (merchant?.ownerUserId === actor.userId) return;
    if (row.createdByUserId === actor.userId) return;
    throw new CheckoutError("CHECKOUT_FORBIDDEN", "Payment link belongs to another merchant");
  }

  async function assertSessionAccess(
    actor: CheckoutActor | null,
    row: SessionRow,
    merchant: MerchantFeeRecord | null,
  ): Promise<void> {
    if (isAdmin(actor)) return;
    if (merchant && actor?.userId === merchant.ownerUserId) return;
    if (row.payerUserId && actor?.userId === row.payerUserId) return;
    if (row.payerUserId === null) return; // Open guest session, holder of the id.
    throw new CheckoutError("CHECKOUT_FORBIDDEN", "Checkout session belongs to another user");
  }

  // ---- Payment links -----------------------------------------------------

  async function createPaymentLink(
    actorIn: CheckoutActor,
    input: CreatePaymentLinkInput,
  ): Promise<PaymentLinkRecord> {
    return await persist(async () => {
      const actor = requireActor(actorIn);
      const title = input.title.trim();
      if (!title || title.length > 200) {
        throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Payment link title is invalid");
      }
      const currency = normalizeCurrencyCode(input.currency);
      if (input.amountMinor !== undefined) assertPositiveAmountMinor(input.amountMinor);

      let merchant: MerchantFeeRecord | null;
      if (input.merchantId?.trim()) {
        merchant = await directory.resolveMerchant(input.merchantId.trim());
        if (!merchant) {
          throw new CheckoutError("CHECKOUT_MERCHANT_NOT_FOUND", "Merchant was not found");
        }
        if (!isAdmin(actor) && merchant.ownerUserId !== actor.userId) {
          throw new CheckoutError("CHECKOUT_FORBIDDEN", "Merchant belongs to another user");
        }
      } else {
        merchant = await directory.findMerchantByOwner(actor.userId);
        if (!merchant) {
          throw new CheckoutError(
            "CHECKOUT_MERCHANT_NOT_FOUND",
            "Create a merchant profile before creating payment links",
          );
        }
      }
      assertMerchantUsable(merchant);

      const oneTime = input.oneTime === true;
      const userSuppliedSlug = input.slug?.trim() ? input.slug : null;
      const base = userSuppliedSlug ?? normalizeSlugBase(title).slice(0, 32);
      const slug = encodeLinkSlug(base, oneTime);

      const attempts = userSuppliedSlug ? 1 : 3;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        const candidateSlug =
          attempt === 0 ? slug : encodeLinkSlug(`${base}-${randomUUID().slice(0, 6)}`, oneTime);
        const [row] = await database
          .insert(paymentLinks)
          .values({
            merchantId: merchant.id,
            createdByUserId: actor.userId,
            slug: candidateSlug,
            title,
            description: input.description?.trim() ? input.description.trim().slice(0, 1000) : null,
            currency,
            amountMinor: input.amountMinor ?? null,
            status: "active",
            successUrl: input.successUrl?.trim() ? input.successUrl.trim().slice(0, 1024) : null,
            cancelUrl: input.cancelUrl?.trim() ? input.cancelUrl.trim().slice(0, 1024) : null,
            expiresAt: input.expiresAt ?? null,
          })
          .onConflictDoNothing({ target: paymentLinks.slug })
          .returning();
        if (row) {
          await recordAudit({
            actorUserId: actor.userId,
            action: "checkout_link.created",
            entityType: "payment_link",
            entityId: row.id,
            currency,
            amountMinor: row.amountMinor,
            meta: { merchantId: merchant.id, slug: row.slug, oneTime },
          });
          return toLinkRecord(row, merchant);
        }
      }
      throw new CheckoutError("CHECKOUT_LINK_SLUG_TAKEN", "Payment link slug is already taken");
    });
  }

  async function listPaymentLinks(
    actorIn: CheckoutActor,
    input: { status?: string; limit?: number; cursor?: string } = {},
  ): Promise<Page<PaymentLinkRecord>> {
    return await persist(async () => {
      const actor = requireActor(actorIn);
      const limit = clampLimit(input.limit);
      const conditions = [];
      if (!isAdmin(actor)) {
        const merchant = await directory.findMerchantByOwner(actor.userId);
        if (!merchant) return { items: [], nextCursor: null };
        conditions.push(eq(paymentLinks.merchantId, merchant.id));
      }
      if (input.status) conditions.push(eq(paymentLinks.status, input.status));
      const cursorDate = parseCursor(input.cursor);
      if (cursorDate) {
        conditions.push(sql`${paymentLinks.createdAt} < ${cursorDate.toISOString()}::timestamptz`);
      }
      const rows = await database
        .select()
        .from(paymentLinks)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(paymentLinks.createdAt), desc(paymentLinks.id))
        .limit(limit + 1);
      const { page, nextCursor } = pageMeta(rows, limit, (row) => row.createdAt);
      const items: PaymentLinkRecord[] = [];
      for (const row of page) {
        items.push(toLinkRecord(row, await resolveLinkMerchant(row)));
      }
      return { items, nextCursor };
    });
  }

  async function getPaymentLink(
    actor: CheckoutActor | null,
    identifier: string,
  ): Promise<PaymentLinkRecord> {
    return await persist(async () => {
      const row = await findLinkRow(identifier);
      if (!row) {
        throw new CheckoutError("CHECKOUT_LINK_NOT_FOUND", "Payment link was not found");
      }
      assertLinkAccessible(actor, row, identifier);
      return toLinkRecord(row, await resolveLinkMerchant(row));
    });
  }

  /**
   * Read-only QR verification for the pay screen: resolves the payment link,
   * binds the payload to its server-side amount and merchant, and returns the
   * customer-safe summary. It never creates a session or moves money; the pay
   * call re-validates the same payload before risk scoring.
   */
  async function verifyCheckoutQr(
    actor: CheckoutActor | null,
    input: VerifyCheckoutQrInput,
  ): Promise<VerifyCheckoutQrResult> {
    return await persist(async () => {
      const row = await findLinkRow(input.paymentLinkId);
      if (!row) {
        throw new CheckoutError("CHECKOUT_LINK_NOT_FOUND", "Payment link was not found");
      }
      assertLinkAccessible(actor, row, input.paymentLinkId);
      assertLinkPayable(row);
      const merchant = await resolveLinkMerchant(row);
      if (!merchant) {
        throw new CheckoutError("CHECKOUT_MERCHANT_NOT_FOUND", "Merchant was not found");
      }
      assertMerchantUsable(merchant);
      const amountMinor = row.amountMinor ?? input.amountMinor;
      if (amountMinor === undefined || amountMinor === null) {
        throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Checkout amount is required");
      }
      assertPositiveAmountMinor(amountMinor);
      const { verification } = await inspectCheckoutQr({
        qr: input,
        amountMinor,
        currency: row.currency,
        merchant,
      });
      return {
        ok: verification.hardRejects.length === 0,
        merchantName: verification.merchantName,
        merchantTrusted: verification.merchantTrusted,
        amountMinor,
        currency: row.currency,
        isDynamic: verification.isDynamic,
        boundAmountDzd: verification.boundAmountDzd,
        warnings: verification.warnings,
        hardRejects: verification.hardRejects,
        reasonCodes: verification.reasonCodes,
      };
    });
  }

  async function updatePaymentLink(
    actorIn: CheckoutActor,
    identifier: string,
    input: UpdatePaymentLinkInput,
  ): Promise<PaymentLinkRecord> {
    return await persist(async () => {
      const actor = requireActor(actorIn);
      const row = await findLinkRow(identifier);
      if (!row) {
        throw new CheckoutError("CHECKOUT_LINK_NOT_FOUND", "Payment link was not found");
      }
      const merchant = await resolveLinkMerchant(row);
      assertLinkOwner(actor, row, merchant);

      const patch: Partial<LinkRow> = { updatedAt: now() };
      if (input.title !== undefined) {
        const title = input.title.trim();
        if (!title || title.length > 200) {
          throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Payment link title is invalid");
        }
        patch.title = title;
      }
      if (input.description !== undefined) {
        patch.description = input.description.trim()
          ? input.description.trim().slice(0, 1000)
          : null;
      }
      if (input.amountMinor !== undefined) {
        if (input.amountMinor !== null) assertPositiveAmountMinor(input.amountMinor);
        patch.amountMinor = input.amountMinor;
      }
      if (input.status !== undefined) {
        if (!(LINK_STATUSES as readonly string[]).includes(input.status)) {
          throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Payment link status is invalid");
        }
        patch.status = input.status;
      }
      if (input.successUrl !== undefined) {
        patch.successUrl = input.successUrl.trim() ? input.successUrl.trim().slice(0, 1024) : null;
      }
      if (input.cancelUrl !== undefined) {
        patch.cancelUrl = input.cancelUrl.trim() ? input.cancelUrl.trim().slice(0, 1024) : null;
      }
      if (input.expiresAt !== undefined) patch.expiresAt = input.expiresAt;
      if (input.oneTime !== undefined) {
        const nextSlug = encodeLinkSlug(row.slug, input.oneTime === true);
        if (nextSlug !== row.slug) {
          const clash = await findLinkRowBySlug(nextSlug);
          if (clash && clash.id !== row.id) {
            throw new CheckoutError(
              "CHECKOUT_LINK_SLUG_TAKEN",
              "Payment link slug is already taken",
            );
          }
          patch.slug = nextSlug;
        }
      }
      const [updated] = await database
        .update(paymentLinks)
        .set(patch)
        .where(eq(paymentLinks.id, row.id))
        .returning();
      if (!updated) {
        throw new CheckoutError("CHECKOUT_LINK_NOT_FOUND", "Payment link was not found");
      }
      await recordAudit({
        actorUserId: actor.userId,
        action: "checkout_link.updated",
        entityType: "payment_link",
        entityId: updated.id,
        currency: updated.currency,
        amountMinor: updated.amountMinor,
        meta: { merchantId: updated.merchantId, slug: updated.slug },
      });
      return toLinkRecord(updated, merchant);
    });
  }

  async function deactivatePaymentLink(
    actor: CheckoutActor,
    identifier: string,
  ): Promise<PaymentLinkRecord> {
    return await updatePaymentLink(actor, identifier, { status: "inactive" });
  }

  // ---- Checkout sessions --------------------------------------------------

  async function hasCompletedSessionForLink(linkId: string): Promise<boolean> {
    const [row] = await database
      .select({ id: checkoutSessions.id })
      .from(checkoutSessions)
      .where(
        and(eq(checkoutSessions.paymentLinkId, linkId), eq(checkoutSessions.status, "completed")),
      )
      .limit(1);
    return Boolean(row);
  }

  function assertLinkPayable(link: LinkRow): void {
    if (link.status !== "active") {
      throw new CheckoutError("CHECKOUT_LINK_INACTIVE", "Payment link is not active");
    }
    if (link.expiresAt && link.expiresAt.getTime() <= now().getTime()) {
      throw new CheckoutError("CHECKOUT_LINK_EXPIRED", "Payment link has expired");
    }
  }

  async function createCheckoutSession(
    actor: CheckoutActor | null,
    input: CreateCheckoutSessionInput,
  ): Promise<CheckoutSessionRecord> {
    return await persist(async () => {
      const currency = normalizeCurrencyCode(input.currency);
      const guestEmail = normalizeGuestEmail(input.guestEmail);
      const expiresInMinutes = input.expiresInMinutes ?? CHECKOUT_DEFAULT_SESSION_EXPIRY_MINUTES;
      if (
        !Number.isSafeInteger(expiresInMinutes) ||
        expiresInMinutes < 1 ||
        expiresInMinutes > 1440
      ) {
        throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Session expiry is invalid");
      }

      const linkIdentifier = input.paymentLinkId?.trim() || input.paymentLinkToken?.trim() || null;
      const idempotencyKey = input.idempotencyKey?.trim() ? input.idempotencyKey.trim() : null;

      if (idempotencyKey) {
        const existing = await findSessionByIdempotencyKey(idempotencyKey);
        if (existing) {
          const merchant = await directory.resolveMerchant(existing.merchantId);
          await assertSessionAccess(actor, existing, merchant);
          const fresh = await expireSessionIfNeeded(existing);
          return toSessionRecord(fresh, merchant);
        }
      }

      let merchant: MerchantFeeRecord | null = null;
      let link: LinkRow | null = null;
      let amountMinor: number | null = input.amountMinor ?? null;

      if (linkIdentifier) {
        link = await findLinkRow(linkIdentifier);
        if (!link) {
          throw new CheckoutError("CHECKOUT_LINK_NOT_FOUND", "Payment link was not found");
        }
        assertLinkPayable(link);
        if (parseLinkSlugMode(link.slug).oneTime && (await hasCompletedSessionForLink(link.id))) {
          throw new CheckoutError(
            "CHECKOUT_LINK_CONSUMED",
            "This one-time payment link was already used",
          );
        }
        if (link.currency !== currency) {
          throw new CheckoutError(
            "CHECKOUT_INVALID_CURRENCY",
            "Currency does not match the payment link",
          );
        }
        if (link.amountMinor !== null) {
          if (amountMinor !== null && amountMinor !== link.amountMinor) {
            throw new CheckoutError(
              "CHECKOUT_INVALID_INPUT",
              "Amount does not match the payment link",
            );
          }
          amountMinor = link.amountMinor;
        }
        merchant = await resolveLinkMerchant(link);
        if (!merchant) {
          throw new CheckoutError("CHECKOUT_MERCHANT_NOT_FOUND", "Merchant was not found");
        }
        if (input.merchantId?.trim()) {
          const stated = await directory.resolveMerchant(input.merchantId.trim());
          if (!stated || stated.id !== merchant.id) {
            throw new CheckoutError(
              "CHECKOUT_INVALID_INPUT",
              "Merchant does not match the payment link",
            );
          }
        }
      } else {
        if (!input.merchantId?.trim()) {
          throw new CheckoutError(
            "CHECKOUT_INVALID_INPUT",
            "A merchant or payment link is required",
          );
        }
        merchant = await directory.resolveMerchant(input.merchantId.trim());
        if (!merchant) {
          throw new CheckoutError("CHECKOUT_MERCHANT_NOT_FOUND", "Merchant was not found");
        }
      }

      assertMerchantUsable(merchant);
      if (amountMinor === null || amountMinor === undefined) {
        throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Checkout amount is required");
      }
      assertPositiveAmountMinor(amountMinor);

      // QR integrity and merchant binding run before the session exists; a
      // rejected payload never reaches risk scoring or the wallet.
      const qr = input.qrPayload
        ? await inspectCheckoutQr({
            qr: input,
            amountMinor,
            currency,
            merchant,
          })
        : null;
      if (qr) assertQrAccepted(qr.verification);

      const quote = computeCheckoutFee({
        amountMinor,
        feeBps: merchant.feeBps,
        feeFixedMinor: merchant.feeFixedMinor,
      });
      const requestedExpiry = new Date(now().getTime() + expiresInMinutes * 60_000);
      const expiresAt =
        link?.expiresAt && link.expiresAt.getTime() < requestedExpiry.getTime()
          ? link.expiresAt
          : requestedExpiry;

      const payerUserId = actor && actor.userId !== merchant.ownerUserId ? actor.userId : null;
      const meta: Record<string, unknown> = {
        ...input.meta,
        merchantSlug: merchant.slug,
        ...(link ? { paymentLinkSlug: link.slug } : {}),
        ...(guestEmail ? { payerEmail: guestEmail } : {}),
        ...(qr
          ? {
              qrVerification: qr.verification,
              qrReasonCodes: qrReasons(qr.validation).map((reason) => reason.code),
            }
          : {}),
      };

      const insertValues = {
        paymentLinkId: link?.id ?? null,
        merchantId: merchant.id,
        payerUserId,
        currency,
        amountMinor,
        feeMinor: quote.feeMinor,
        netMinor: quote.netMinor,
        status: "pending",
        idempotencyKey,
        expiresAt,
        meta,
      };
      const [row] = await database
        .insert(checkoutSessions)
        .values(insertValues)
        .onConflictDoNothing({ target: checkoutSessions.idempotencyKey })
        .returning();
      let created: SessionRow | null = row ?? null;
      if (!created && idempotencyKey) {
        created = await findSessionByIdempotencyKey(idempotencyKey);
      }
      if (!created) {
        throw new CheckoutError(
          "CHECKOUT_PERSISTENCE_FAILED",
          "Checkout session could not be created",
        );
      }
      await recordAudit({
        actorUserId: actor?.userId ?? null,
        action: "checkout_session.created",
        entityType: "checkout_session",
        entityId: created.id,
        currency,
        amountMinor,
        meta: {
          merchantId: merchant.id,
          paymentLinkId: link?.id ?? null,
          feeMinor: quote.feeMinor,
          guestEmailPresent: guestEmail !== null,
        },
      });
      return toSessionRecord(created, merchant);
    });
  }

  async function getCheckoutSession(
    actor: CheckoutActor | null,
    sessionId: string,
  ): Promise<CheckoutSessionRecord> {
    return await persist(async () => {
      const found = await findSessionRow(sessionId);
      if (!found) {
        throw new CheckoutError("CHECKOUT_SESSION_NOT_FOUND", "Checkout session was not found");
      }
      const merchant = await directory.resolveMerchant(found.merchantId);
      await assertSessionAccess(actor, found, merchant);
      const fresh = await expireSessionIfNeeded(found);
      return toSessionRecord(fresh, merchant);
    });
  }

  async function listCheckoutSessions(
    actorIn: CheckoutActor,
    input: {
      role?: "payer" | "merchant" | "all";
      status?: string;
      limit?: number;
      cursor?: string;
    } = {},
  ): Promise<Page<CheckoutSessionRecord>> {
    return await persist(async () => {
      const actor = requireActor(actorIn);
      const limit = clampLimit(input.limit);
      const role = input.role ?? "all";
      const ownedMerchant = isAdmin(actor)
        ? null
        : await directory.findMerchantByOwner(actor.userId);
      const conditions = [];
      if (role === "payer") {
        conditions.push(eq(checkoutSessions.payerUserId, actor.userId));
      } else if (role === "merchant") {
        if (!ownedMerchant && !isAdmin(actor)) return { items: [], nextCursor: null };
        if (ownedMerchant) conditions.push(eq(checkoutSessions.merchantId, ownedMerchant.id));
      } else {
        const parts = [eq(checkoutSessions.payerUserId, actor.userId)];
        if (ownedMerchant) parts.push(eq(checkoutSessions.merchantId, ownedMerchant.id));
        conditions.push(or(...parts));
      }
      if (input.status) conditions.push(eq(checkoutSessions.status, input.status));
      const cursorDate = parseCursor(input.cursor);
      if (cursorDate) {
        conditions.push(
          sql`${checkoutSessions.createdAt} < ${cursorDate.toISOString()}::timestamptz`,
        );
      }
      const rows = await database
        .select()
        .from(checkoutSessions)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(checkoutSessions.createdAt), desc(checkoutSessions.id))
        .limit(limit + 1);
      const { page, nextCursor } = pageMeta(rows, limit, (row) => row.createdAt);
      const items: CheckoutSessionRecord[] = [];
      for (const row of page) {
        const fresh = await expireSessionIfNeeded(row);
        items.push(toSessionRecord(fresh, await directory.resolveMerchant(fresh.merchantId)));
      }
      return { items, nextCursor };
    });
  }

  async function cancelCheckoutSession(
    actorIn: CheckoutActor,
    sessionId: string,
  ): Promise<CheckoutSessionRecord> {
    return await persist(async () => {
      const actor = requireActor(actorIn);
      const found = await findSessionRow(sessionId);
      if (!found) {
        throw new CheckoutError("CHECKOUT_SESSION_NOT_FOUND", "Checkout session was not found");
      }
      const merchant = await directory.resolveMerchant(found.merchantId);
      const isMerchantOwner = Boolean(merchant && actor.userId === merchant.ownerUserId);
      const isPayer = found.payerUserId !== null && found.payerUserId === actor.userId;
      if (!isAdmin(actor) && !isMerchantOwner && !isPayer) {
        throw new CheckoutError("CHECKOUT_FORBIDDEN", "Checkout session belongs to another user");
      }
      const fresh = await expireSessionIfNeeded(found);
      if (fresh.status !== "pending") {
        throw new CheckoutError(
          "CHECKOUT_NOT_CANCELLABLE",
          "Checkout session cannot be cancelled in its current state",
        );
      }
      const [updated] = await database
        .update(checkoutSessions)
        .set({ status: "cancelled", updatedAt: now() })
        .where(and(eq(checkoutSessions.id, fresh.id), eq(checkoutSessions.status, "pending")))
        .returning();
      if (!updated) {
        throw new CheckoutError(
          "CHECKOUT_NOT_CANCELLABLE",
          "Checkout session cannot be cancelled in its current state",
        );
      }
      await recordAudit({
        actorUserId: actor.userId,
        action: "checkout_session.cancelled",
        entityType: "checkout_session",
        entityId: updated.id,
        currency: updated.currency,
        amountMinor: updated.amountMinor,
        meta: { merchantId: updated.merchantId },
      });
      if (merchant && !isMerchantOwner) {
        await notify({
          userId: merchant.ownerUserId,
          kind: "payment.cancelled",
          title: "Checkout cancelled",
          body: "A checkout session was cancelled by the payer.",
          href: "/pay",
          data: { checkoutSessionId: updated.id },
        });
      }
      return toSessionRecord(updated, merchant);
    });
  }

  // ---- Purchase invoice ---------------------------------------------------

  async function findInvoiceRow(identifier: string): Promise<InvoiceRow | null> {
    if (isUuidLike(identifier.trim())) {
      const [byId] = await database
        .select()
        .from(invoices)
        .where(eq(invoices.id, identifier.trim()))
        .limit(1);
      if (byId) return byId;
    }
    const [bySession] = await database
      .select()
      .from(invoices)
      .where(eq(invoices.idempotencyKey, `checkout-invoice:${identifier.trim()}`))
      .limit(1);
    return bySession ?? null;
  }

  async function ensureInvoice(
    session: SessionRow,
    merchant: MerchantFeeRecord,
  ): Promise<InvoiceRow | null> {
    const idempotencyKey = `checkout-invoice:${session.id}`;
    const existing = await findInvoiceRow(session.id);
    if (existing) return existing;
    const payerEmail =
      metaString(session.meta, "payerEmail") ??
      (session.payerUserId ? await directory.resolveUserEmail(session.payerUserId) : null);
    const [row] = await database
      .insert(invoices)
      .values({
        merchantId: merchant.id,
        payerUserId: session.payerUserId,
        payerEmail,
        number: invoiceNumberForSession(session.id, merchant.slug),
        currency: session.currency,
        amountMinor: session.amountMinor,
        feeMinor: session.feeMinor,
        netMinor: session.netMinor,
        taxMinor: 0,
        status: "paid",
        dueAt: null,
        paidAt: session.paidAt ?? now(),
        ledgerTransactionId: session.ledgerTransactionId,
        idempotencyKey,
        meta: {
          checkoutSessionId: session.id,
          ...(session.paymentLinkId ? { paymentLinkId: session.paymentLinkId } : {}),
        },
      })
      .onConflictDoNothing({ target: invoices.idempotencyKey })
      .returning();
    if (row) {
      await recordAudit({
        actorUserId: session.payerUserId,
        action: "checkout.invoice_created",
        entityType: "invoice",
        entityId: row.id,
        currency: session.currency,
        amountMinor: session.amountMinor,
        meta: { checkoutSessionId: session.id, merchantId: merchant.id },
      });
      return row;
    }
    return await findInvoiceRow(session.id);
  }

  /**
   * Buyer invoice view data by invoice id or checkout session id. The frozen
   * checkout contract has no invoice read, so the web `/invoices/[id]` route
   * reads through the merchant namespace (A06); this service method is the
   * same ownership-checked read for the integrator and tests.
   */
  async function getCheckoutInvoice(
    actorIn: CheckoutActor,
    identifier: string,
  ): Promise<CheckoutInvoiceRecord> {
    return await persist(async () => {
      const actor = requireActor(actorIn);
      const row = await findInvoiceRow(identifier);
      if (!row) {
        throw new CheckoutError("CHECKOUT_INVOICE_NOT_FOUND", "Invoice was not found");
      }
      const merchant = await directory.resolveMerchant(row.merchantId);
      const isParty =
        isAdmin(actor) ||
        row.payerUserId === actor.userId ||
        merchant?.ownerUserId === actor.userId;
      if (!isParty) {
        throw new CheckoutError("CHECKOUT_FORBIDDEN", "Invoice belongs to another user");
      }
      return toInvoiceRecord(row, merchant);
    });
  }

  // ---- Pay ----------------------------------------------------------------

  async function updateSessionMeta(
    sessionId: string,
    patch: Partial<SessionRow>,
  ): Promise<SessionRow> {
    const [row] = await database
      .update(checkoutSessions)
      .set({ ...patch, updatedAt: now() })
      .where(eq(checkoutSessions.id, sessionId))
      .returning();
    if (!row) {
      throw new CheckoutError("CHECKOUT_SESSION_NOT_FOUND", "Checkout session was not found");
    }
    return row;
  }

  async function payCheckoutSession(
    actorIn: CheckoutActor,
    input: PayCheckoutSessionInput,
  ): Promise<PayCheckoutResult> {
    return await persist(async () => {
      const actor = requireActor(actorIn);
      if (!input.idempotencyKey?.trim()) {
        throw new CheckoutError("CHECKOUT_INVALID_INPUT", "Idempotency key is required");
      }
      const found = await findSessionRow(input.sessionId);
      if (!found) {
        throw new CheckoutError("CHECKOUT_SESSION_NOT_FOUND", "Checkout session was not found");
      }
      const merchant = await directory.resolveMerchant(found.merchantId);
      if (!merchant) {
        throw new CheckoutError("CHECKOUT_MERCHANT_NOT_FOUND", "Merchant was not found");
      }
      assertMerchantUsable(merchant);

      const session = await expireSessionIfNeeded(found);
      const guestEmail = normalizeGuestEmail(input.guestEmail);

      if (session.status === "completed") {
        const sameAttempt =
          metaString(session.meta, "payIdempotencyKey") === input.idempotencyKey.trim() &&
          session.payerUserId === actor.userId;
        if (!sameAttempt) {
          throw new CheckoutError("CHECKOUT_ALREADY_PAID", "Checkout session was already paid");
        }
        let invoice: InvoiceRow | null = null;
        try {
          invoice = await ensureInvoice(session, merchant);
        } catch {
          invoice = null;
        }
        return {
          session: toSessionRecord(session, merchant),
          transferId: session.transferId,
          ledgerTransactionId: session.ledgerTransactionId,
          invoiceId: invoice?.id ?? metaString(session.meta, "invoiceId"),
        };
      }
      if (session.status === "expired") {
        throw new CheckoutError("CHECKOUT_SESSION_EXPIRED", "Checkout session has expired");
      }
      if (actor.userId === merchant.ownerUserId) {
        throw new CheckoutError(
          "CHECKOUT_SELF_PAYMENT",
          "A merchant cannot pay their own checkout",
        );
      }
      if (session.payerUserId && session.payerUserId !== actor.userId) {
        throw new CheckoutError("CHECKOUT_FORBIDDEN", "Checkout session belongs to another payer");
      }
      if (session.status === "cancelled") {
        throw new CheckoutError(
          "CHECKOUT_SESSION_NOT_PAYABLE",
          "Checkout session cannot be paid in its current state",
        );
      }
      if (session.status === "held") {
        throw new CheckoutError(
          "CHECKOUT_PAYMENT_HELD",
          "Payment is held for review; funds are frozen",
        );
      }
      if (session.status === "failed") {
        if (metaString(session.meta, "riskDecision") === "block") {
          throw new CheckoutError(
            "CHECKOUT_RISK_BLOCKED",
            "The payment was blocked by risk policy",
          );
        }
        throw new CheckoutError(
          "CHECKOUT_SESSION_NOT_PAYABLE",
          "Checkout session cannot be paid in its current state",
        );
      }
      if (session.status !== "pending") {
        throw new CheckoutError(
          "CHECKOUT_SESSION_NOT_PAYABLE",
          "Checkout session cannot be paid in its current state",
        );
      }

      // Re-validate the source link at pay time (deactivated/expired/consumed).
      let link: LinkRow | null = null;
      if (session.paymentLinkId) {
        link = await findLinkRowById(session.paymentLinkId);
        if (link) {
          if (parseLinkSlugMode(link.slug).oneTime && (await hasCompletedSessionForLink(link.id))) {
            throw new CheckoutError(
              "CHECKOUT_LINK_CONSUMED",
              "This one-time payment link was already used",
            );
          }
          assertLinkPayable(link);
        }
      }
      if (await directory.isUserBlocked(merchant.ownerUserId)) {
        throw new CheckoutError("CHECKOUT_RECIPIENT_BLOCKED", "Merchant cannot receive payments");
      }

      // Re-validate the scanned payload against the server-side session amount
      // and merchant before risk scoring. The session amount is authoritative,
      // never the amount printed on the QR.
      const qr = input.qrPayload
        ? await inspectCheckoutQr({
            qr: input,
            amountMinor: session.amountMinor,
            currency: session.currency,
            merchant,
          })
        : null;
      if (qr) assertQrAccepted(qr.verification);
      const qrSnapshot = qr?.verification ?? qrVerificationFromMeta(session.meta);
      const qrReasonCodes = qr
        ? qrReasons(qr.validation).map((reason) => reason.code)
        : stringList(session.meta.qrReasonCodes);

      const payerBalance = await ledger.getBalanceByOwnerCurrency(actor.userId, session.currency);
      if (!payerBalance) {
        throw new CheckoutError("CHECKOUT_WALLET_NOT_FOUND", "Payer wallet was not found");
      }
      let payoutWalletId = merchant.payoutWalletId;
      if (!payoutWalletId) {
        const ownerBalance = await ledger.getBalanceByOwnerCurrency(
          merchant.ownerUserId,
          session.currency,
        );
        payoutWalletId = ownerBalance?.walletId ?? null;
      }
      if (!payoutWalletId) {
        throw new CheckoutError(
          "CHECKOUT_WALLET_NOT_FOUND",
          "Merchant payout wallet was not found",
        );
      }
      if (merchant.payoutWalletId) {
        const payout = await ledger.getBalance(merchant.payoutWalletId);
        if (payout.ownerUserId !== merchant.ownerUserId) {
          throw new CheckoutError(
            "CHECKOUT_WALLET_NOT_FOUND",
            "Merchant payout wallet was not found",
          );
        }
      }

      // Fee snapshot on the session row is authoritative; recompute only if corrupt.
      const quote =
        session.feeMinor + session.netMinor === session.amountMinor
          ? { feeMinor: session.feeMinor, netMinor: session.netMinor }
          : computeCheckoutFee({
              amountMinor: session.amountMinor,
              feeBps: merchant.feeBps,
              feeFixedMinor: merchant.feeFixedMinor,
            });

      // Step-up resume: the ONLY way past a prior challenge is a server-side
      // verification of the one-time OTP bound to this session. A boolean in
      // the request body is never trusted.
      const pendingChallengeId = metaString(session.meta, "challengeId");
      const priorRiskIntent = metaString(session.meta, "riskDecision");
      let stepUpVerified = false;
      if (priorRiskIntent === "challenge") {
        if (!challenge || !input.challengeId) {
          throw new CheckoutError(
            "CHECKOUT_CHALLENGE_REQUIRED",
            "Verification is required before this payment can complete",
            { meta: pendingChallengeId ? { challengeId: pendingChallengeId } : undefined },
          );
        }
        if (pendingChallengeId && input.challengeId !== pendingChallengeId) {
          throw new CheckoutError(
            "CHECKOUT_CHALLENGE_INVALID",
            "This challenge does not belong to this checkout session",
          );
        }
        await challenge.verify({
          actor,
          sessionId: session.id,
          challengeId: input.challengeId,
          code: input.otpCode ?? "",
        });
        stepUpVerified = true;
      }

      const evaluation = await risk.evaluate({
        action: "checkout",
        actorUserId: actor.userId,
        walletId: payerBalance.walletId,
        counterpartyUserId: merchant.ownerUserId,
        currency: session.currency,
        amountMinor: session.amountMinor,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        meta: {
          checkoutSessionId: session.id,
          merchantId: merchant.id,
          paymentLinkId: session.paymentLinkId,
          feeMinor: quote.feeMinor,
          stepUpVerified,
          guestEmailPresent: guestEmail !== null || metaString(session.meta, "payerEmail") !== null,
          qrVerified: qrSnapshot !== null,
          qrMerchantName: qrSnapshot?.merchantName ?? null,
          qrWarnings: qrSnapshot?.warnings ?? [],
          qrReasonCodes,
        },
      });

      // The QR fraud detector runs on the same server-derived subject as the
      // rules engine. Its action is combined with the rules decision; a
      // detector review/challenge/hold always buys step-up, never silence.
      const fraudAssessment = fraud
        ? await fraud.assess({
            actor,
            subjectId: session.id,
            merchantId: merchant.id,
            amountMinor: session.amountMinor,
            currency: session.currency,
            ipAddress: input.ipAddress ?? null,
            userAgent: input.userAgent ?? null,
            deviceId: metaString(session.meta, "deviceId"),
            qrId: merchant.id,
          })
        : null;
      const gate = combineCheckoutGate({
        risk: evaluation.decision,
        fraudAction: fraudAssessment?.action ?? null,
        fraudDecision: fraudAssessment?.decision ?? null,
      });

      const intentMeta: Record<string, unknown> = {
        ...session.meta,
        payIdempotencyKey: input.idempotencyKey.trim(),
        ...(guestEmail ? { payerEmail: guestEmail } : {}),
        ...(qr ? { qrVerification: qr.verification, qrReasonCodes } : {}),
        ...(fraudAssessment
          ? {
              fraudAssessmentId: fraudAssessment.assessmentId,
              fraudAction: fraudAssessment.action,
              fraudReasonCodes: fraudAssessment.reasonCodes,
            }
          : {}),
      };

      if (gate === "block") {
        await updateSessionMeta(session.id, {
          status: "failed",
          payerUserId: actor.userId,
          meta: { ...intentMeta, riskDecision: "block" },
        });
        await recordAudit({
          actorUserId: actor.userId,
          action: "checkout_session.blocked",
          entityType: "checkout_session",
          entityId: session.id,
          currency: session.currency,
          amountMinor: session.amountMinor,
          meta: { merchantId: merchant.id },
        });
        throw new CheckoutError("CHECKOUT_RISK_BLOCKED", "The payment was blocked by risk policy");
      }
      if (gate === "challenge" && !stepUpVerified) {
        let challengeId = pendingChallengeId;
        let otpCode: string | null = null;
        if (challenge) {
          const issued = await challenge.issue({
            actor,
            sessionId: session.id,
            amountMinor: session.amountMinor,
            currency: session.currency,
            ipAddress: input.ipAddress ?? null,
            userAgent: input.userAgent ?? null,
            score: evaluation.score,
            action: "challenge",
          });
          challengeId = issued.challengeId;
          otpCode = issued.otpCode;
        }
        await updateSessionMeta(session.id, {
          payerUserId: actor.userId,
          meta: {
            ...intentMeta,
            riskDecision: "challenge",
            ...(challengeId ? { challengeId } : {}),
          },
        });
        await recordAudit({
          actorUserId: actor.userId,
          action: "checkout_session.challenged",
          entityType: "checkout_session",
          entityId: session.id,
          currency: session.currency,
          amountMinor: session.amountMinor,
          meta: { merchantId: merchant.id, challengeId },
        });
        throw new CheckoutError(
          "CHECKOUT_CHALLENGE_REQUIRED",
          "Verification is required before this payment can complete",
          {
            meta: {
              ...(challengeId ? { challengeId } : {}),
              ...(otpCode ? { otpCode } : {}),
            },
          },
        );
      }
      if (gate === "hold") {
        let hold;
        try {
          hold = await ledger.createHold({
            walletId: payerBalance.walletId,
            amountMinor: session.amountMinor,
            currency: session.currency,
            reason: "risk_hold",
            idempotencyKey: `checkout-hold:${session.id}`,
            actorUserId: actor.userId,
          });
        } catch (error) {
          mapLedgerError(error);
          throw error;
        }
        await updateSessionMeta(session.id, {
          status: "held",
          payerUserId: actor.userId,
          meta: { ...intentMeta, riskDecision: "hold", holdId: hold.id },
        });
        await recordAudit({
          actorUserId: actor.userId,
          action: "checkout_session.held",
          entityType: "checkout_session",
          entityId: session.id,
          currency: session.currency,
          amountMinor: session.amountMinor,
          meta: { merchantId: merchant.id, holdId: hold.id },
        });
        await notify({
          userId: actor.userId,
          kind: "payment.held",
          title: "Payment held",
          body: "Your checkout payment is being reviewed and the funds are frozen.",
          href: "/pay",
          data: { checkoutSessionId: session.id },
        });
        throw new CheckoutError(
          "CHECKOUT_PAYMENT_HELD",
          "Payment is held for review; funds are frozen",
        );
      }

      // Customer-protection gate (daily limit, frozen account) inside the
      // posting path, so a client cannot skip the preflight by calling pay
      // directly. It reads committed rows: two concurrent payments can still
      // both pass before either posts (a serialized check would need a
      // database lock around this block).
      if (safety) {
        try {
          await safety.assertPaymentAllowed(
            { userId: actor.userId, role: actor.role ?? "user" },
            { amountMinor: session.amountMinor, currency: session.currency },
          );
        } catch (error) {
          const code =
            error && typeof error === "object" && "code" in error
              ? (error as { code?: unknown }).code
              : null;
          if (code === "SAFETY_DAILY_LIMIT_EXCEEDED") {
            throw new CheckoutError(
              "CHECKOUT_DAILY_LIMIT_EXCEEDED",
              "This payment exceeds your remaining daily limit",
              {
                cause: error,
                meta:
                  error && typeof error === "object" && "meta" in error
                    ? ((error as { meta?: Record<string, unknown> }).meta ?? undefined)
                    : undefined,
              },
            );
          }
          if (code === "SAFETY_ACCOUNT_FROZEN") {
            throw new CheckoutError("CHECKOUT_FORBIDDEN", "This account is frozen", {
              cause: error,
            });
          }
          throw error;
        }
      }

      // Allow: atomically claim pending -> completed before posting (the
      // same claim pattern as A04 request payments). Concurrent payers lose
      // the conditional update and see ALREADY_PAID; the deterministic
      // ledger idempotency key prevents any double posting. On posting
      // failure the claim is released back to pending for a retry.
      const previousPayerUserId = session.payerUserId;
      const claimedMeta: Record<string, unknown> = {
        ...intentMeta,
        riskDecision: "allow",
        feeMinor: quote.feeMinor,
        netMinor: quote.netMinor,
      };
      const [claimed] = await database
        .update(checkoutSessions)
        .set({
          status: "completed",
          payerUserId: actor.userId,
          feeMinor: quote.feeMinor,
          netMinor: quote.netMinor,
          paidAt: now(),
          meta: claimedMeta,
          updatedAt: now(),
        })
        .where(and(eq(checkoutSessions.id, session.id), eq(checkoutSessions.status, "pending")))
        .returning();
      if (!claimed) {
        const current = await findSessionRow(session.id);
        if (current?.status === "completed") {
          if (
            current.payerUserId === actor.userId &&
            metaString(current.meta, "payIdempotencyKey") === input.idempotencyKey.trim()
          ) {
            return {
              session: toSessionRecord(current, merchant),
              transferId: current.transferId,
              ledgerTransactionId: current.ledgerTransactionId,
              invoiceId: metaString(current.meta, "invoiceId"),
            };
          }
          throw new CheckoutError("CHECKOUT_ALREADY_PAID", "Checkout session was already paid");
        }
        if (current?.status === "held") {
          throw new CheckoutError(
            "CHECKOUT_PAYMENT_HELD",
            "Payment is held for review; funds are frozen",
          );
        }
        if (current) {
          const fresh = await expireSessionIfNeeded(current);
          if (fresh.status === "expired") {
            throw new CheckoutError("CHECKOUT_SESSION_EXPIRED", "Checkout session has expired");
          }
        }
        throw new CheckoutError(
          "CHECKOUT_SESSION_NOT_PAYABLE",
          "Checkout session cannot be paid in its current state",
        );
      }

      let postedId: string;
      try {
        const entries = [
          {
            walletId: payerBalance.walletId,
            amountMinor: -session.amountMinor,
            currency: session.currency,
          },
          { walletId: payoutWalletId, amountMinor: quote.netMinor, currency: session.currency },
        ];
        if (quote.feeMinor > 0) {
          const feeWalletId = await directory.findSystemWalletId("fee_revenue", session.currency);
          if (!feeWalletId) {
            throw new CheckoutError(
              "CHECKOUT_WALLET_NOT_FOUND",
              "Fee revenue wallet was not found",
            );
          }
          entries.push({
            walletId: feeWalletId,
            amountMinor: quote.feeMinor,
            currency: session.currency,
          });
        }
        const posted = await ledger.postTransaction({
          kind: "checkout",
          currency: session.currency,
          entries,
          idempotencyKey: `checkout:${session.id}`,
          actorUserId: actor.userId,
          referenceType: "checkout_session",
          referenceId: session.id,
          meta: {
            feeMinor: quote.feeMinor,
            merchantId: merchant.id,
            paymentLinkId: session.paymentLinkId,
          },
        });
        postedId = posted.id;
      } catch (error) {
        const revertMeta: Record<string, unknown> = {
          ...session.meta,
          ...(guestEmail ? { payerEmail: guestEmail } : {}),
        };
        await database
          .update(checkoutSessions)
          .set({
            status: "pending",
            payerUserId: previousPayerUserId,
            paidAt: null,
            meta: revertMeta,
            updatedAt: now(),
          })
          .where(eq(checkoutSessions.id, session.id));
        mapLedgerError(error);
        throw error;
      }

      let completed = await updateSessionMeta(session.id, {
        ledgerTransactionId: postedId,
        feeMinor: quote.feeMinor,
        netMinor: quote.netMinor,
      });

      let invoice: InvoiceRow | null = null;
      try {
        invoice = await ensureInvoice({ ...completed }, merchant);
      } catch {
        invoice = null;
      }
      if (invoice) {
        completed = await updateSessionMeta(session.id, {
          meta: { ...completed.meta, invoiceId: invoice.id },
        });
      }

      if (link && parseLinkSlugMode(link.slug).oneTime) {
        try {
          await database
            .update(paymentLinks)
            .set({ status: "inactive", updatedAt: now() })
            .where(and(eq(paymentLinks.id, link.id), eq(paymentLinks.status, "active")));
        } catch {
          // Session-level consumed check still blocks reuse.
        }
      }

      await recordAudit({
        actorUserId: actor.userId,
        action: "checkout_session.completed",
        entityType: "checkout_session",
        entityId: completed.id,
        currency: completed.currency,
        amountMinor: completed.amountMinor,
        meta: {
          merchantId: merchant.id,
          paymentLinkId: completed.paymentLinkId,
          feeMinor: quote.feeMinor,
          netMinor: quote.netMinor,
          ledgerTransactionId: postedId,
          ...(invoice ? { invoiceId: invoice.id } : {}),
        },
      });
      await notify({
        userId: actor.userId,
        kind: "payment.sent",
        title: "Payment sent",
        body: `You paid ${completed.amountMinor} ${completed.currency} minor units.`,
        href: invoice ? `/invoices/${invoice.id}` : "/pay",
        data: { checkoutSessionId: completed.id, amountMinor: completed.amountMinor },
      });
      await notify({
        userId: merchant.ownerUserId,
        kind: "payment.received",
        title: "Payment received",
        body: `You received ${quote.netMinor} ${completed.currency} minor units.`,
        href: "/pay",
        data: { checkoutSessionId: completed.id, amountMinor: quote.netMinor },
      });
      await publishEvent({
        id: `checkout:${completed.id}`,
        type: "payment.completed",
        userId: merchant.ownerUserId,
        amountMinor: completed.amountMinor,
        currency: completed.currency,
        referenceType: "checkout_session",
        referenceId: completed.id,
        paymentId: postedId,
        recipientEmail: merchant.email,
        href: "/pay",
        meta: {
          checkoutSessionId: completed.id,
          merchantId: merchant.id,
          feeMinor: quote.feeMinor,
          netMinor: quote.netMinor,
          ...(invoice ? { invoiceId: invoice.id } : {}),
        },
      });

      return {
        session: toSessionRecord(completed, merchant),
        transferId: completed.transferId,
        ledgerTransactionId: postedId,
        invoiceId: invoice?.id ?? null,
      };
    });
  }

  return {
    createPaymentLink,
    listPaymentLinks,
    getPaymentLink,
    verifyCheckoutQr,
    updatePaymentLink,
    deactivatePaymentLink,
    createCheckoutSession,
    getCheckoutSession,
    listCheckoutSessions,
    cancelCheckoutSession,
    payCheckoutSession,
    getCheckoutInvoice,
  };
}

export type CheckoutService = ReturnType<typeof createCheckoutService>;

/**
 * Request-scoped composition: real ledger + audit, the shared real risk
 * port (`createRiskPortForRequest`, A08), the Drizzle merchant directory,
 * notifications, and the A11 developer event fan-out.
 */
export function createCheckoutServiceForRequest(): CheckoutService {
  const ledger = createLedgerServiceForRequest() as unknown as CheckoutLedgerPort;
  return createCheckoutService({
    ledger,
    risk: createRiskPortForRequest(),
    audit: ledger,
    directory: createDrizzleCheckoutDirectory(),
    notifier: createCheckoutNotifier(),
    events: createCheckoutEventPublisher(),
    safety: createSafetyService(),
    challenge: createRiskCheckoutChallengePort(),
    fraud: createCheckoutFraudPort(),
  });
}
