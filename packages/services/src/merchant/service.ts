import "server-only";

import { and, asc, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import {
  db as defaultDb,
  invoices,
  ledgerTransactions,
  merchants,
  paymentLinks,
  products,
  storedObjects,
  transfers,
  users,
  wallets,
} from "@repo/database";
import { createLedgerService, isLedgerError } from "../ledger/index";
import type { AuditPort, RiskPort } from "../ledger/ports";
import { createRiskPortForRequest } from "../application/composition/ledger";
import {
  createDrizzleMerchantDirectory,
  createMerchantNotifier,
  createMerchantPaymentEventPublisher,
} from "./adapters";
import type {
  CreateInvoiceInput,
  InvoiceRecord,
  MerchantActor,
  MerchantRecord,
  Page,
  PayoutRecord,
  ProductRecord,
} from "./contracts";
import { MerchantError, isMerchantError } from "./errors";
import type {
  MerchantDirectoryPort,
  MerchantLedgerPort,
  MerchantNotifierPort,
  MerchantPaymentEventPort,
  MerchantPort,
} from "./ports";
import {
  MERCHANT_FEE_POLICY,
  assertNonNegativeIntegerMinor,
  assertPayoutThreshold,
  assertPositiveAmountMinor,
  computeMerchantFee,
  invoiceNumberForSequence,
  normalizeCurrencyCode,
  normalizeMerchantSlug,
  productPaymentLinkSlug,
  validateFeeSchedule,
} from "./pure";

type Database = typeof defaultDb;
type MerchantRow = typeof merchants.$inferSelect;
type ProductRow = typeof products.$inferSelect;
type InvoiceRow = typeof invoices.$inferSelect;

export interface MerchantServiceDependencies {
  database?: Database;
  ledger?: MerchantLedgerPort;
  risk?: RiskPort;
  audit?: AuditPort;
  directory?: MerchantDirectoryPort;
  notifier?: MerchantNotifierPort;
  events?: MerchantPaymentEventPort;
  now?: () => Date;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

function requireActor(actor: MerchantActor): string {
  const userId = actor?.userId?.trim();
  if (!userId) {
    throw new MerchantError("MERCHANT_UNAUTHENTICATED", "Authentication is required");
  }
  return userId;
}

function assertIdempotencyKey(key: string): string {
  const trimmed = key?.trim() ?? "";
  if (trimmed.length < 8 || trimmed.length > 128) {
    throw new MerchantError("MERCHANT_INVALID_INPUT", "Idempotency key is invalid");
  }
  return trimmed;
}

function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized) || normalized.length > 255) {
    throw new MerchantError("MERCHANT_INVALID_INPUT", "Email address is invalid");
  }
  return normalized;
}

function trimmedRequired(value: string, field: string, max: number): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed.length > max) {
    throw new MerchantError("MERCHANT_INVALID_INPUT", `${field} is invalid`);
  }
  return trimmed;
}

async function persist<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isMerchantError(error)) throw error;
    if (isLedgerError(error)) throw mapLedgerError(error);
    throw new MerchantError(
      "MERCHANT_PERSISTENCE_FAILED",
      "The merchant operation could not be committed",
      { cause: error },
    );
  }
}

function mapLedgerError(error: import("../ledger/errors").LedgerError): MerchantError {
  switch (error.code) {
    case "LEDGER_INSUFFICIENT_FUNDS":
      return new MerchantError("MERCHANT_INSUFFICIENT_FUNDS", "Insufficient available balance", {
        cause: error,
      });
    case "LEDGER_WALLET_NOT_FOUND":
      return new MerchantError("MERCHANT_WALLET_NOT_FOUND", "Wallet was not found", {
        cause: error,
      });
    case "LEDGER_INVALID_AMOUNT":
      return new MerchantError("MERCHANT_INVALID_AMOUNT", "Amount is invalid", { cause: error });
    case "LEDGER_INVALID_ENTRY":
    case "LEDGER_UNBALANCED":
    case "LEDGER_WALLET_CURRENCY_MISMATCH":
      return new MerchantError("MERCHANT_INVALID_INPUT", "The request is invalid", {
        cause: error,
      });
    default:
      return new MerchantError(
        "MERCHANT_PERSISTENCE_FAILED",
        "The merchant operation could not be committed",
        { cause: error },
      );
  }
}

function clampLimit(limit?: number): number {
  return Math.min(Math.max(limit ?? 20, 1), 100);
}

interface CursorPayload {
  createdAt: string;
  id: string;
}

function encodeCursor(createdAt: Date, id: string): string {
  const payload: CursorPayload = { createdAt: createdAt.toISOString(), id };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(cursor?: string): CursorPayload | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as CursorPayload;
    if (typeof parsed.createdAt !== "string" || typeof parsed.id !== "string") {
      throw new Error("bad cursor");
    }
    const at = new Date(parsed.createdAt);
    if (Number.isNaN(at.getTime())) throw new Error("bad cursor");
    return { createdAt: at.toISOString(), id: parsed.id };
  } catch {
    throw new MerchantError("MERCHANT_INVALID_INPUT", "Pagination cursor is invalid");
  }
}

function pageRows<T extends { createdAt: Date; id: string }>(rows: T[], limit: number): Page<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}

export function createMerchantService(deps: MerchantServiceDependencies = {}): MerchantPort {
  const database = deps.database ?? defaultDb;
  const ledger: MerchantLedgerPort =
    deps.ledger ?? (createLedgerService({ database }) as unknown as MerchantLedgerPort);
  const risk: RiskPort = deps.risk ?? createRiskPortForRequest();
  const audit: AuditPort = deps.audit ?? ledger;
  const directory: MerchantDirectoryPort =
    deps.directory ?? createDrizzleMerchantDirectory(database);
  const notifier: MerchantNotifierPort = deps.notifier ?? createMerchantNotifier();
  const events: MerchantPaymentEventPort = deps.events ?? createMerchantPaymentEventPublisher();
  const now = deps.now ?? (() => new Date());

  async function safeAudit(entry: Parameters<AuditPort["record"]>[0]): Promise<void> {
    try {
      await audit.record(entry);
    } catch {
      // Supplementary audit must never undo or mask committed work; the
      // ledger posting itself already wrote its audit row.
    }
  }

  async function notify(
    input: Parameters<MerchantNotifierPort["publishToUser"]>[0],
  ): Promise<void> {
    try {
      await notifier.publishToUser(input);
    } catch {
      // Notifications are best-effort and must never fail money movement.
    }
  }

  async function publishEvent(
    event: Parameters<MerchantPaymentEventPort["publish"]>[0],
  ): Promise<void> {
    try {
      await events.publish(event);
    } catch {
      // Developer fan-out is best-effort after commit.
    }
  }

  // ---- Row lookups --------------------------------------------------------

  async function findMerchantByOwner(ownerUserId: string): Promise<MerchantRow | null> {
    const [row] = await database
      .select()
      .from(merchants)
      .where(eq(merchants.ownerUserId, ownerUserId))
      .limit(1);
    return row ?? null;
  }

  async function findMerchantById(merchantId: string): Promise<MerchantRow | null> {
    const [row] = await database
      .select()
      .from(merchants)
      .where(eq(merchants.id, merchantId))
      .limit(1);
    return row ?? null;
  }

  async function findMerchantBySlug(slug: string): Promise<MerchantRow | null> {
    const [row] = await database.select().from(merchants).where(eq(merchants.slug, slug)).limit(1);
    return row ?? null;
  }

  async function requireMerchant(ownerUserId: string): Promise<MerchantRow> {
    const merchant = await findMerchantByOwner(ownerUserId);
    if (!merchant) {
      throw new MerchantError(
        "MERCHANT_NOT_FOUND",
        "Merchant onboarding is required before this operation",
      );
    }
    if (merchant.status === "suspended") {
      throw new MerchantError("MERCHANT_FORBIDDEN", "Merchant account is suspended");
    }
    return merchant;
  }

  async function findProduct(merchantId: string, productId: string): Promise<ProductRow | null> {
    const [row] = await database
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.merchantId, merchantId)))
      .limit(1);
    return row ?? null;
  }

  async function findInvoiceById(invoiceId: string): Promise<InvoiceRow | null> {
    const [row] = await database.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    return row ?? null;
  }

  async function findUserEmail(userId: string): Promise<string | null> {
    const [user] = await database
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return user?.email ?? null;
  }

  async function ensureUserWallet(
    userId: string,
    currency: string,
  ): Promise<typeof wallets.$inferSelect> {
    const [existing] = await database
      .select()
      .from(wallets)
      .where(
        and(
          eq(wallets.ownerUserId, userId),
          eq(wallets.kind, "user"),
          eq(wallets.currency, currency),
        ),
      )
      .orderBy(asc(wallets.createdAt))
      .limit(1);
    if (existing) return existing;
    const [created] = await database
      .insert(wallets)
      .values({
        ownerUserId: userId,
        kind: "user",
        label: `merchant ${currency}`,
        currency,
        balanceMinor: 0,
        heldMinor: 0,
        status: "active",
      })
      .returning();
    return created!;
  }

  async function resolvePayoutWallet(
    merchant: MerchantRow,
    currency: string,
  ): Promise<typeof wallets.$inferSelect> {
    if (merchant.payoutWalletId) {
      const [wallet] = await database
        .select()
        .from(wallets)
        .where(eq(wallets.id, merchant.payoutWalletId))
        .limit(1);
      if (
        wallet &&
        wallet.currency === currency &&
        wallet.ownerUserId === merchant.ownerUserId &&
        wallet.kind === "user"
      ) {
        return wallet;
      }
    }
    const wallet = await ensureUserWallet(merchant.ownerUserId, currency);
    if (wallet.id !== merchant.payoutWalletId) {
      await database
        .update(merchants)
        .set({ payoutWalletId: wallet.id, updatedAt: now() })
        .where(eq(merchants.id, merchant.id));
    }
    return wallet;
  }

  async function findSystemWallet(
    systemKind: string,
    currency: string,
    code: "MERCHANT_CLEARING_NOT_FOUND" | "MERCHANT_FEE_WALLET_NOT_FOUND",
  ): Promise<string> {
    const walletId = await directory.findSystemWalletId(systemKind, currency);
    if (!walletId) {
      throw new MerchantError(code, "System wallet is not available for this currency");
    }
    return walletId;
  }

  // ---- Mapping -------------------------------------------------------------

  function merchantLogoPrefix(ownerUserId: string): string {
    return `merchant-logos/${ownerUserId}/`;
  }

  function productImagePrefix(ownerUserId: string, productId: string): string {
    return `product-images/${ownerUserId}/${productId}/`;
  }

  async function validateLogoKey(ownerUserId: string, key: string): Promise<string> {
    const trimmed = key.trim();
    if (!trimmed.startsWith(merchantLogoPrefix(ownerUserId)) || trimmed.length > 512) {
      throw new MerchantError("MERCHANT_INVALID_INPUT", "Logo storage key is invalid");
    }
    if (!(await directory.hasOwnedStorageObject(ownerUserId, trimmed))) {
      throw new MerchantError("MERCHANT_INVALID_INPUT", "Logo storage object was not found");
    }
    return trimmed;
  }

  async function validateProductImageKey(
    ownerUserId: string,
    productId: string,
    key: string,
  ): Promise<string> {
    const trimmed = key.trim();
    if (!trimmed.startsWith(productImagePrefix(ownerUserId, productId)) || trimmed.length > 512) {
      throw new MerchantError("MERCHANT_INVALID_INPUT", "Product image storage key is invalid");
    }
    if (!(await directory.hasOwnedStorageObject(ownerUserId, trimmed))) {
      throw new MerchantError(
        "MERCHANT_INVALID_INPUT",
        "Product image storage object was not found",
      );
    }
    return trimmed;
  }

  async function toMerchantRecord(row: MerchantRow): Promise<MerchantRecord> {
    const logoStorageKey = await directory.findLatestStorageKey(
      row.ownerUserId,
      merchantLogoPrefix(row.ownerUserId),
    );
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
      logoStorageKey,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  interface LinkInfo {
    id: string;
    slug: string;
  }

  async function linkInfosForProducts(rows: ProductRow[]): Promise<Map<string, LinkInfo>> {
    const slugs = rows.map((row) => productPaymentLinkSlug(row.id));
    if (slugs.length === 0) return new Map();
    const linkRows = await database
      .select({ id: paymentLinks.id, slug: paymentLinks.slug })
      .from(paymentLinks)
      .where(inArray(paymentLinks.slug, slugs));
    const bySlug = new Map(linkRows.map((link) => [link.slug, link.id]));
    const result = new Map<string, LinkInfo>();
    for (const row of rows) {
      const slug = productPaymentLinkSlug(row.id);
      const id = bySlug.get(slug);
      if (id) result.set(row.id, { id, slug });
    }
    return result;
  }

  async function imageKeysForProducts(
    ownerUserId: string,
    rows: ProductRow[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (rows.length === 0) return result;
    const prefix = `product-images/${ownerUserId}/`;
    const objectRows = await database
      .select({ storageKey: storedObjects.storageKey })
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.ownerId, ownerUserId),
          eq(storedObjects.status, "ready"),
          sql`${storedObjects.storageKey} like ${`${prefix}%`}`,
        ),
      )
      .orderBy(desc(storedObjects.createdAt), desc(storedObjects.id))
      .limit(500);
    const wanted = new Set(rows.map((row) => row.id));
    for (const object of objectRows) {
      const key = object.storageKey;
      if (!key) continue;
      const productId = key.slice(prefix.length).split("/")[0];
      if (productId && wanted.has(productId) && !result.has(productId)) {
        result.set(productId, key);
      }
    }
    return result;
  }

  function toProductRecord(
    row: ProductRow,
    link: LinkInfo | undefined,
    imageStorageKey: string | null,
  ): ProductRecord {
    return {
      id: row.id,
      merchantId: row.merchantId,
      name: row.name,
      description: row.description,
      sku: row.sku,
      currency: row.currency,
      priceMinor: row.priceMinor,
      status: row.status,
      paymentLinkId: link?.id ?? null,
      paymentLinkSlug: link?.slug ?? productPaymentLinkSlug(row.id),
      imageStorageKey,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  function toInvoiceRecord(row: InvoiceRow): InvoiceRecord {
    return {
      id: row.id,
      merchantId: row.merchantId,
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
      meta: row.meta ?? {},
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  // ---- Payment-link sync (A05 table, minted lazily by this slice) ---------

  function linkStatusForProductStatus(status: string): string {
    if (status === "active") return "active";
    if (status === "archived") return "archived";
    return "inactive";
  }

  async function findLinkBySlug(slug: string): Promise<typeof paymentLinks.$inferSelect | null> {
    const [row] = await database
      .select()
      .from(paymentLinks)
      .where(eq(paymentLinks.slug, slug))
      .limit(1);
    return row ?? null;
  }

  async function syncProductLink(product: ProductRow, ownerUserId: string): Promise<LinkInfo> {
    const slug = productPaymentLinkSlug(product.id);
    const status = linkStatusForProductStatus(product.status);
    const existing = await findLinkBySlug(slug);
    if (!existing) {
      const [inserted] = await database
        .insert(paymentLinks)
        .values({
          merchantId: product.merchantId,
          createdByUserId: ownerUserId,
          slug,
          title: product.name,
          description: product.description,
          currency: product.currency,
          amountMinor: product.priceMinor,
          status,
        })
        .onConflictDoNothing({ target: paymentLinks.slug })
        .returning();
      if (inserted) return { id: inserted.id, slug };
      const raced = await findLinkBySlug(slug);
      if (!raced) {
        throw new MerchantError(
          "MERCHANT_PERSISTENCE_FAILED",
          "Product payment link could not be created",
        );
      }
      return { id: raced.id, slug };
    }
    await database
      .update(paymentLinks)
      .set({
        title: product.name,
        description: product.description,
        currency: product.currency,
        amountMinor: product.priceMinor,
        status,
        updatedAt: now(),
      })
      .where(eq(paymentLinks.id, existing.id));
    return { id: existing.id, slug };
  }

  // ---- Risk ----------------------------------------------------------------

  async function evaluateRisk(input: {
    action: string;
    actorUserId: string;
    walletId: string;
    counterpartyUserId?: string | null;
    currency: string;
    amountMinor: number;
    meta?: Readonly<Record<string, unknown>>;
  }): Promise<void> {
    const result = await risk.evaluate({
      action: input.action,
      actorUserId: input.actorUserId,
      walletId: input.walletId,
      counterpartyUserId: input.counterpartyUserId ?? null,
      currency: input.currency,
      amountMinor: input.amountMinor,
      meta: input.meta ?? {},
    });
    if (result.decision === "allow") return;
    const code =
      result.decision === "block"
        ? "MERCHANT_RISK_BLOCKED"
        : result.decision === "challenge"
          ? "MERCHANT_RISK_CHALLENGE_REQUIRED"
          : "MERCHANT_RISK_HOLD";
    throw new MerchantError(code, "The operation was stopped by risk policy", {
      meta: { decision: result.decision, score: result.score },
    });
  }

  // ---- Merchant profile -----------------------------------------------------

  async function getMyMerchant(actor: MerchantActor): Promise<MerchantRecord | null> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const row = await findMerchantByOwner(userId);
      return row ? await toMerchantRecord(row) : null;
    });
  }

  async function createMerchant(
    actor: MerchantActor,
    input: Parameters<MerchantPort["createMerchant"]>[1],
  ): Promise<MerchantRecord> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const businessName = trimmedRequired(input.businessName, "Business name", 200);
      const slug = normalizeMerchantSlug(input.slug);
      const email = normalizeEmail(input.email);
      // Algerian platform: DZD is the default settlement currency. A QR
      // payment is validated as DZD-only, so defaulting to USD would create a
      // merchant that can never accept a QR payment.
      const currency = input.currency ? normalizeCurrencyCode(input.currency) : "DZD";
      const logoStorageKey = input.logoStorageKey
        ? await validateLogoKey(userId, input.logoStorageKey)
        : undefined;

      const existing = await findMerchantByOwner(userId);
      if (existing) {
        throw new MerchantError(
          "MERCHANT_CONFLICT",
          "A merchant profile already exists for this account",
        );
      }
      if (await findMerchantBySlug(slug)) {
        throw new MerchantError("MERCHANT_SLUG_TAKEN", "Merchant slug is already taken");
      }

      const wallet = await ensureUserWallet(userId, currency);
      const inserted = await database
        .insert(merchants)
        .values({
          ownerUserId: userId,
          businessName,
          slug,
          email,
          currency,
          status: "active",
          feeBps: MERCHANT_FEE_POLICY.defaultFeeBps,
          feeFixedMinor: MERCHANT_FEE_POLICY.defaultFeeFixedMinor,
          payoutWalletId: wallet.id,
        })
        .onConflictDoNothing({ target: merchants.ownerUserId })
        .returning();
      if (!inserted[0]) {
        const raced = await findMerchantByOwner(userId);
        if (raced) {
          throw new MerchantError(
            "MERCHANT_CONFLICT",
            "A merchant profile already exists for this account",
          );
        }
        if (await findMerchantBySlug(slug)) {
          throw new MerchantError("MERCHANT_SLUG_TAKEN", "Merchant slug is already taken");
        }
        throw new MerchantError(
          "MERCHANT_PERSISTENCE_FAILED",
          "Merchant profile could not be created",
        );
      }
      const created = inserted[0];
      await safeAudit({
        actorUserId: userId,
        action: "merchant.created",
        entityType: "merchant",
        entityId: created.id,
        currency,
        meta: {
          slug,
          feeBps: created.feeBps,
          feeFixedMinor: created.feeFixedMinor,
          ...(logoStorageKey ? { logoStorageKey } : {}),
        },
      });
      return await toMerchantRecord(created);
    });
  }

  async function updateMerchant(
    actor: MerchantActor,
    input: Parameters<MerchantPort["updateMerchant"]>[1],
  ): Promise<MerchantRecord> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const merchant = await requireMerchant(userId);
      const patch: Partial<MerchantRow> = { updatedAt: now() };
      if (input.businessName !== undefined) {
        patch.businessName = trimmedRequired(input.businessName, "Business name", 200);
      }
      if (input.email !== undefined) {
        patch.email = normalizeEmail(input.email);
      }
      const nextFeeBps = input.feeBps ?? merchant.feeBps;
      const nextFeeFixed = input.feeFixedMinor ?? merchant.feeFixedMinor;
      if (input.feeBps !== undefined || input.feeFixedMinor !== undefined) {
        validateFeeSchedule(nextFeeBps, nextFeeFixed);
        patch.feeBps = nextFeeBps;
        patch.feeFixedMinor = nextFeeFixed;
      }
      const logoStorageKey = input.logoStorageKey
        ? await validateLogoKey(userId, input.logoStorageKey)
        : undefined;

      const [updated] = await database
        .update(merchants)
        .set(patch)
        .where(eq(merchants.id, merchant.id))
        .returning();
      if (!updated) throw new MerchantError("MERCHANT_NOT_FOUND", "Merchant was not found");

      if (
        patch.feeBps !== undefined &&
        (patch.feeBps !== merchant.feeBps || patch.feeFixedMinor !== merchant.feeFixedMinor)
      ) {
        await safeAudit({
          actorUserId: userId,
          action: "merchant.fee_schedule_updated",
          entityType: "merchant",
          entityId: merchant.id,
          currency: merchant.currency,
          meta: {
            previousFeeBps: merchant.feeBps,
            previousFeeFixedMinor: merchant.feeFixedMinor,
            feeBps: updated.feeBps,
            feeFixedMinor: updated.feeFixedMinor,
          },
        });
      }
      if (logoStorageKey) {
        await safeAudit({
          actorUserId: userId,
          action: "merchant.logo_updated",
          entityType: "merchant",
          entityId: merchant.id,
          currency: merchant.currency,
          meta: { logoStorageKey },
        });
      }
      return await toMerchantRecord(updated);
    });
  }

  // ---- Products -------------------------------------------------------------

  async function listProducts(
    actor: MerchantActor,
    input: { limit?: number; cursor?: string } = {},
  ): Promise<Page<ProductRecord>> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const merchant = await requireMerchant(userId);
      const limit = clampLimit(input.limit);
      const cursor = decodeCursor(input.cursor);
      const conditions = [eq(products.merchantId, merchant.id)];
      if (cursor) {
        conditions.push(
          or(
            lt(products.createdAt, new Date(cursor.createdAt)),
            and(eq(products.createdAt, new Date(cursor.createdAt)), lt(products.id, cursor.id)),
          )!,
        );
      }
      const rows = await database
        .select()
        .from(products)
        .where(and(...conditions))
        .orderBy(desc(products.createdAt), desc(products.id))
        .limit(limit + 1);
      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      const links = await linkInfosForProducts(page);
      const images = await imageKeysForProducts(userId, page);
      const last = page[page.length - 1];
      return {
        items: page.map((row) =>
          toProductRecord(row, links.get(row.id), images.get(row.id) ?? null),
        ),
        nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
      };
    });
  }

  async function createProduct(
    actor: MerchantActor,
    input: Parameters<MerchantPort["createProduct"]>[1],
  ): Promise<ProductRecord> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const merchant = await requireMerchant(userId);
      const name = trimmedRequired(input.name, "Product name", 200);
      const currency = normalizeCurrencyCode(input.currency);
      assertPositiveAmountMinor(input.priceMinor);
      const description = input.description?.trim()
        ? input.description.trim().slice(0, 2000)
        : null;
      const sku = input.sku?.trim() ? input.sku.trim().slice(0, 128) : null;

      if (sku) {
        const [duplicate] = await database
          .select({ id: products.id })
          .from(products)
          .where(and(eq(products.merchantId, merchant.id), eq(products.sku, sku)))
          .limit(1);
        if (duplicate) {
          throw new MerchantError("MERCHANT_SKU_TAKEN", "Product SKU already exists");
        }
      }

      const inserted = await database
        .insert(products)
        .values({
          merchantId: merchant.id,
          name,
          description,
          sku,
          currency,
          priceMinor: input.priceMinor,
          status: "active",
        })
        .onConflictDoNothing({ target: [products.merchantId, products.sku] })
        .returning();
      if (!inserted[0]) {
        throw new MerchantError("MERCHANT_SKU_TAKEN", "Product SKU already exists");
      }
      const product = inserted[0];
      const link = await syncProductLink(product, userId);
      await safeAudit({
        actorUserId: userId,
        action: "product.created",
        entityType: "product",
        entityId: product.id,
        currency,
        amountMinor: product.priceMinor,
        meta: { merchantId: merchant.id, paymentLinkSlug: link.slug, sku },
      });
      return toProductRecord(product, link, null);
    });
  }

  async function updateProduct(
    actor: MerchantActor,
    input: Parameters<MerchantPort["updateProduct"]>[1],
  ): Promise<ProductRecord> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const merchant = await requireMerchant(userId);
      const product = await findProduct(merchant.id, input.productId);
      if (!product) {
        throw new MerchantError("MERCHANT_PRODUCT_NOT_FOUND", "Product was not found");
      }
      const patch: Partial<ProductRow> = { updatedAt: now() };
      if (input.name !== undefined) {
        patch.name = trimmedRequired(input.name, "Product name", 200);
      }
      if (input.description !== undefined) {
        patch.description = input.description.trim()
          ? input.description.trim().slice(0, 2000)
          : null;
      }
      if (input.priceMinor !== undefined) {
        assertPositiveAmountMinor(input.priceMinor);
        patch.priceMinor = input.priceMinor;
      }
      if (input.status !== undefined) {
        if (!["active", "inactive", "archived"].includes(input.status)) {
          throw new MerchantError("MERCHANT_INVALID_INPUT", "Product status is invalid");
        }
        patch.status = input.status;
      }
      const imageStorageKey = input.imageStorageKey
        ? await validateProductImageKey(userId, product.id, input.imageStorageKey)
        : undefined;

      const [updated] = await database
        .update(products)
        .set(patch)
        .where(eq(products.id, product.id))
        .returning();
      if (!updated) {
        throw new MerchantError("MERCHANT_PRODUCT_NOT_FOUND", "Product was not found");
      }
      const link = await syncProductLink(updated, userId);
      await safeAudit({
        actorUserId: userId,
        action: "product.updated",
        entityType: "product",
        entityId: product.id,
        currency: updated.currency,
        amountMinor: updated.priceMinor,
        meta: {
          merchantId: merchant.id,
          paymentLinkSlug: link.slug,
          ...(patch.priceMinor !== undefined ? { previousPriceMinor: product.priceMinor } : {}),
          ...(imageStorageKey ? { imageStorageKey } : {}),
        },
      });
      return toProductRecord(
        updated,
        link,
        imageStorageKey ??
          (await directory.findLatestStorageKey(userId, productImagePrefix(userId, product.id))),
      );
    });
  }

  async function deactivateProduct(
    actor: MerchantActor,
    input: { productId: string },
  ): Promise<ProductRecord> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const merchant = await requireMerchant(userId);
      const product = await findProduct(merchant.id, input.productId);
      if (!product) {
        throw new MerchantError("MERCHANT_PRODUCT_NOT_FOUND", "Product was not found");
      }
      const [updated] = await database
        .update(products)
        .set({ status: "inactive", updatedAt: now() })
        .where(eq(products.id, product.id))
        .returning();
      if (!updated) {
        throw new MerchantError("MERCHANT_PRODUCT_NOT_FOUND", "Product was not found");
      }
      const link = await syncProductLink(updated, userId);
      await safeAudit({
        actorUserId: userId,
        action: "product.deactivated",
        entityType: "product",
        entityId: product.id,
        currency: updated.currency,
        amountMinor: updated.priceMinor,
        meta: { merchantId: merchant.id, paymentLinkSlug: link.slug },
      });
      return toProductRecord(
        updated,
        link,
        await directory.findLatestStorageKey(userId, productImagePrefix(userId, product.id)),
      );
    });
  }

  // ---- Invoices -------------------------------------------------------------

  async function invoiceByIdempotencyKey(key: string): Promise<InvoiceRow | null> {
    const [row] = await database
      .select()
      .from(invoices)
      .where(eq(invoices.idempotencyKey, key))
      .limit(1);
    return row ?? null;
  }

  async function resolveInvoicePayer(
    merchant: MerchantRow,
    input: CreateInvoiceInput,
  ): Promise<{ payerUserId: string | null; payerEmail: string | null }> {
    let payerUserId = input.payerUserId?.trim() ? input.payerUserId.trim() : null;
    let payerEmail = input.payerEmail?.trim() ? input.payerEmail.trim().toLowerCase() : null;
    if (payerEmail) payerEmail = normalizeEmail(payerEmail);
    if (payerUserId) {
      if (payerUserId === merchant.ownerUserId) {
        throw new MerchantError("MERCHANT_SELF_PAYMENT", "A merchant cannot invoice themselves");
      }
      if (!(await directory.userExists(payerUserId))) {
        throw new MerchantError("MERCHANT_PAYER_NOT_FOUND", "Payer was not found");
      }
      if (!payerEmail) {
        const email = await findUserEmail(payerUserId);
        payerEmail = email?.toLowerCase() ?? null;
      }
    } else if (payerEmail) {
      const found = await directory.findUserByEmail(payerEmail);
      if (found) {
        payerUserId = found.userId;
        if (payerUserId === merchant.ownerUserId) {
          throw new MerchantError("MERCHANT_SELF_PAYMENT", "A merchant cannot invoice themselves");
        }
      }
    }
    return { payerUserId, payerEmail };
  }

  async function buildInvoiceMeta(
    merchant: MerchantRow,
    input: CreateInvoiceInput,
  ): Promise<Record<string, unknown>> {
    const meta: Record<string, unknown> = { ...input.meta };

    if (input.productId?.trim()) {
      const product = await findProduct(merchant.id, input.productId.trim());
      if (!product) {
        throw new MerchantError("MERCHANT_PRODUCT_NOT_FOUND", "Product was not found");
      }
      meta.productId = product.id;
      meta.productSnapshot = {
        productId: product.id,
        name: product.name,
        sku: product.sku,
        currency: product.currency,
        priceMinor: product.priceMinor,
      };
    }

    if (input.checkoutSessionId?.trim()) {
      const session = await directory.getCheckoutSession(input.checkoutSessionId.trim());
      if (!session || session.merchantId !== merchant.id) {
        throw new MerchantError(
          "MERCHANT_CHECKOUT_SESSION_NOT_FOUND",
          "Checkout session was not found",
        );
      }
      meta.checkoutSessionId = session.id;
      meta.checkoutSessionSnapshot = {
        sessionId: session.id,
        status: session.status,
        currency: session.currency,
        amountMinor: session.amountMinor,
        feeMinor: session.feeMinor,
        netMinor: session.netMinor,
      };
    }

    if (input.lineItems && input.lineItems.length > 0) {
      if (input.lineItems.length > 50) {
        throw new MerchantError("MERCHANT_INVALID_INPUT", "Too many invoice line items");
      }
      let total = 0;
      const items: Record<string, unknown>[] = [];
      for (const item of input.lineItems) {
        const name = trimmedRequired(item.name, "Line item name", 200);
        if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 100_000) {
          throw new MerchantError("MERCHANT_INVALID_INPUT", "Line item quantity is invalid");
        }
        assertPositiveAmountMinor(item.unitPriceMinor);
        let productId: string | null = null;
        if (item.productId?.trim()) {
          const product = await findProduct(merchant.id, item.productId.trim());
          if (!product) {
            throw new MerchantError("MERCHANT_PRODUCT_NOT_FOUND", "Product was not found");
          }
          productId = product.id;
        }
        const lineTotalMinor = item.quantity * item.unitPriceMinor;
        if (!Number.isSafeInteger(lineTotalMinor)) {
          throw new MerchantError("MERCHANT_INVALID_AMOUNT", "Line item total is invalid");
        }
        total += lineTotalMinor;
        items.push({
          productId,
          name,
          quantity: item.quantity,
          unitPriceMinor: item.unitPriceMinor,
          lineTotalMinor,
        });
      }
      if (total !== input.amountMinor) {
        throw new MerchantError(
          "MERCHANT_INVALID_INPUT",
          "Line items must sum to the invoice amount",
        );
      }
      meta.lineItems = items;
    }
    return meta;
  }

  async function createInvoice(
    actor: MerchantActor,
    input: CreateInvoiceInput,
  ): Promise<InvoiceRecord> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const merchant = await requireMerchant(userId);
      const currency = normalizeCurrencyCode(input.currency);
      assertPositiveAmountMinor(input.amountMinor);
      const taxMinor = input.taxMinor ?? 0;
      assertNonNegativeIntegerMinor(taxMinor, "Tax amount");
      const idempotencyKey = input.idempotencyKey?.trim()
        ? assertIdempotencyKey(input.idempotencyKey)
        : null;

      if (idempotencyKey) {
        const existing = await invoiceByIdempotencyKey(idempotencyKey);
        if (existing) {
          if (
            existing.merchantId !== merchant.id ||
            existing.amountMinor !== input.amountMinor ||
            existing.currency !== currency
          ) {
            throw new MerchantError(
              "MERCHANT_IDEMPOTENCY_CONFLICT",
              "Idempotency key was already used with different details",
            );
          }
          return toInvoiceRecord(existing);
        }
      }

      const { payerUserId, payerEmail } = await resolveInvoicePayer(merchant, input);
      const meta = await buildInvoiceMeta(merchant, input);

      let dueAt: Date | null = null;
      if (input.dueAt !== undefined && input.dueAt !== null) {
        dueAt = new Date(input.dueAt);
        if (Number.isNaN(dueAt.getTime())) {
          throw new MerchantError("MERCHANT_INVALID_INPUT", "Due date is invalid");
        }
      }

      // Fee snapshot: later schedule edits never rewrite this invoice.
      const quote = computeMerchantFee({
        amountMinor: input.amountMinor,
        feeBps: merchant.feeBps,
        feeFixedMinor: merchant.feeFixedMinor,
      });

      let created: InvoiceRow | null = null;
      for (let attempt = 0; attempt < 5 && !created; attempt++) {
        const countRows = await database
          .select({ value: sql<number>`count(*)::int` })
          .from(invoices)
          .where(eq(invoices.merchantId, merchant.id));
        const sequence = (countRows[0]?.value ?? 0) + 1 + attempt;
        try {
          const inserted = await database
            .insert(invoices)
            .values({
              merchantId: merchant.id,
              payerUserId,
              payerEmail,
              number: invoiceNumberForSequence(sequence),
              currency,
              amountMinor: input.amountMinor,
              feeMinor: quote.feeMinor,
              netMinor: quote.netMinor,
              taxMinor,
              status: "draft",
              dueAt,
              idempotencyKey,
              meta,
            })
            .onConflictDoNothing({
              target: [invoices.merchantId, invoices.number],
            })
            .returning();
          created = inserted[0] ?? null;
        } catch {
          // Number/idempotency unique race: resolve by re-read below.
          if (idempotencyKey) {
            const raced = await invoiceByIdempotencyKey(idempotencyKey);
            if (raced) {
              if (
                raced.merchantId !== merchant.id ||
                raced.amountMinor !== input.amountMinor ||
                raced.currency !== currency
              ) {
                throw new MerchantError(
                  "MERCHANT_IDEMPOTENCY_CONFLICT",
                  "Idempotency key was already used with different details",
                );
              }
              return toInvoiceRecord(raced);
            }
          }
          continue;
        }
      }
      if (!created && idempotencyKey) {
        const raced = await invoiceByIdempotencyKey(idempotencyKey);
        if (raced) return toInvoiceRecord(raced);
      }
      if (!created) {
        throw new MerchantError("MERCHANT_PERSISTENCE_FAILED", "Invoice could not be created");
      }
      await safeAudit({
        actorUserId: userId,
        action: "invoice.created",
        entityType: "invoice",
        entityId: created.id,
        currency,
        amountMinor: created.amountMinor,
        meta: {
          number: created.number,
          merchantId: merchant.id,
          payerUserId,
          feeMinor: quote.feeMinor,
          netMinor: quote.netMinor,
          ...(typeof meta.productId === "string" ? { productId: meta.productId } : {}),
          ...(typeof meta.checkoutSessionId === "string"
            ? { checkoutSessionId: meta.checkoutSessionId }
            : {}),
        },
      });
      return toInvoiceRecord(created);
    });
  }

  async function listInvoices(
    actor: MerchantActor,
    input: { limit?: number; cursor?: string; status?: string } = {},
  ): Promise<Page<InvoiceRecord>> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const merchant = await findMerchantByOwner(userId);
      const limit = clampLimit(input.limit);
      const cursor = decodeCursor(input.cursor);
      const visibility = merchant
        ? or(eq(invoices.merchantId, merchant.id), eq(invoices.payerUserId, userId))!
        : eq(invoices.payerUserId, userId);
      const conditions = [visibility];
      if (input.status?.trim()) conditions.push(eq(invoices.status, input.status.trim()));
      if (cursor) {
        conditions.push(
          or(
            lt(invoices.createdAt, new Date(cursor.createdAt)),
            and(eq(invoices.createdAt, new Date(cursor.createdAt)), lt(invoices.id, cursor.id)),
          )!,
        );
      }
      const rows = await database
        .select()
        .from(invoices)
        .where(and(...conditions))
        .orderBy(desc(invoices.createdAt), desc(invoices.id))
        .limit(limit + 1);
      const page = pageRows(rows, limit);
      return { items: page.items.map(toInvoiceRecord), nextCursor: page.nextCursor };
    });
  }

  async function assertInvoiceParty(
    actorUserId: string,
    invoice: InvoiceRow,
  ): Promise<MerchantRow> {
    const merchant = await findMerchantById(invoice.merchantId);
    if (!merchant) {
      throw new MerchantError("MERCHANT_INVOICE_NOT_FOUND", "Invoice was not found");
    }
    if (merchant.ownerUserId === actorUserId) return merchant;
    if (invoice.payerUserId && invoice.payerUserId === actorUserId) return merchant;
    if (!invoice.payerUserId && invoice.payerEmail) {
      const email = await findUserEmail(actorUserId);
      if (email && email.toLowerCase() === invoice.payerEmail.toLowerCase()) return merchant;
    }
    throw new MerchantError("MERCHANT_FORBIDDEN", "Invoice belongs to another user");
  }

  async function getInvoice(
    actor: MerchantActor,
    input: { invoiceId: string },
  ): Promise<InvoiceRecord> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const invoice = await findInvoiceById(input.invoiceId);
      if (!invoice) {
        throw new MerchantError("MERCHANT_INVOICE_NOT_FOUND", "Invoice was not found");
      }
      await assertInvoiceParty(userId, invoice);
      return toInvoiceRecord(invoice);
    });
  }

  async function requireOwnedInvoice(
    actorUserId: string,
    invoiceId: string,
  ): Promise<{ merchant: MerchantRow; invoice: InvoiceRow }> {
    const invoice = await findInvoiceById(invoiceId);
    if (!invoice) {
      throw new MerchantError("MERCHANT_INVOICE_NOT_FOUND", "Invoice was not found");
    }
    const merchant = await findMerchantById(invoice.merchantId);
    if (!merchant || merchant.ownerUserId !== actorUserId) {
      throw new MerchantError("MERCHANT_FORBIDDEN", "Invoice belongs to another merchant");
    }
    return { merchant, invoice };
  }

  async function issueInvoice(
    actor: MerchantActor,
    input: { invoiceId: string },
  ): Promise<InvoiceRecord> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const { merchant, invoice } = await requireOwnedInvoice(userId, input.invoiceId);
      if (invoice.status !== "draft") {
        throw new MerchantError("MERCHANT_CONFLICT", "Only a draft invoice can be issued");
      }
      const [updated] = await database
        .update(invoices)
        .set({ status: "issued", updatedAt: now() })
        .where(and(eq(invoices.id, invoice.id), eq(invoices.status, "draft")))
        .returning();
      if (!updated) {
        throw new MerchantError("MERCHANT_CONFLICT", "Only a draft invoice can be issued");
      }
      await safeAudit({
        actorUserId: userId,
        action: "invoice.issued",
        entityType: "invoice",
        entityId: invoice.id,
        currency: invoice.currency,
        amountMinor: invoice.amountMinor,
        meta: { number: invoice.number, merchantId: merchant.id, payerUserId: invoice.payerUserId },
      });
      if (invoice.payerUserId) {
        await notify({
          userId: invoice.payerUserId,
          kind: "invoice.issued",
          title: "Invoice received",
          body: `Invoice ${invoice.number} for ${invoice.amountMinor} ${invoice.currency} minor units is ready to pay.`,
          href: "/merchant",
          data: { invoiceId: invoice.id, number: invoice.number },
        });
      }
      return toInvoiceRecord(updated);
    });
  }

  async function voidInvoice(
    actor: MerchantActor,
    input: { invoiceId: string; reason?: string },
  ): Promise<InvoiceRecord> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const { merchant, invoice } = await requireOwnedInvoice(userId, input.invoiceId);
      if (invoice.status !== "draft" && invoice.status !== "issued") {
        throw new MerchantError(
          "MERCHANT_CONFLICT",
          "Only a draft or issued invoice can be voided",
        );
      }
      const reason = input.reason?.trim() ? input.reason.trim().slice(0, 500) : null;
      const [updated] = await database
        .update(invoices)
        .set({
          status: "voided",
          updatedAt: now(),
          meta: { ...invoice.meta, voidReason: reason },
        })
        .where(eq(invoices.id, invoice.id))
        .returning();
      if (!updated) {
        throw new MerchantError("MERCHANT_INVOICE_NOT_FOUND", "Invoice was not found");
      }
      await safeAudit({
        actorUserId: userId,
        action: "invoice.voided",
        entityType: "invoice",
        entityId: invoice.id,
        currency: invoice.currency,
        amountMinor: invoice.amountMinor,
        meta: { number: invoice.number, merchantId: merchant.id, reason },
      });
      return toInvoiceRecord(updated);
    });
  }

  async function findTransferByIdempotencyKey(
    key: string,
  ): Promise<typeof transfers.$inferSelect | null> {
    const [row] = await database
      .select()
      .from(transfers)
      .where(eq(transfers.idempotencyKey, key))
      .limit(1);
    return row ?? null;
  }

  async function payInvoice(
    actor: MerchantActor,
    input: { invoiceId: string; idempotencyKey: string },
  ): Promise<{ invoice: InvoiceRecord; transferId: string | null }> {
    const userId = requireActor(actor);
    const idempotencyKey = assertIdempotencyKey(input.idempotencyKey);
    return await persist(async () => {
      const invoice = await findInvoiceById(input.invoiceId);
      if (!invoice) {
        throw new MerchantError("MERCHANT_INVOICE_NOT_FOUND", "Invoice was not found");
      }
      const merchant = await findMerchantById(invoice.merchantId);
      if (!merchant) {
        throw new MerchantError("MERCHANT_INVOICE_NOT_FOUND", "Invoice was not found");
      }
      if (userId === merchant.ownerUserId) {
        throw new MerchantError("MERCHANT_SELF_PAYMENT", "A merchant cannot pay their own invoice");
      }
      // Object-level payer authorization.
      if (invoice.payerUserId && invoice.payerUserId !== userId) {
        throw new MerchantError(
          "MERCHANT_FORBIDDEN",
          "Only the designated payer can pay this invoice",
        );
      }
      if (!invoice.payerUserId && invoice.payerEmail) {
        const email = await findUserEmail(userId);
        if (!email || email.toLowerCase() !== invoice.payerEmail.toLowerCase()) {
          throw new MerchantError(
            "MERCHANT_FORBIDDEN",
            "Only the designated payer can pay this invoice",
          );
        }
      }
      if (await directory.isUserBlocked(userId)) {
        throw new MerchantError("MERCHANT_FORBIDDEN", "Payer cannot make payments");
      }
      if (await directory.isUserBlocked(merchant.ownerUserId)) {
        throw new MerchantError("MERCHANT_FORBIDDEN", "Recipient cannot receive payments");
      }

      const existingTransfer = await findTransferByIdempotencyKey(idempotencyKey);
      const payKeyOf = (row: InvoiceRow): string | null =>
        typeof row.meta?.payIdempotencyKey === "string" ? row.meta.payIdempotencyKey : null;

      if (invoice.status === "paid") {
        if (payKeyOf(invoice) === idempotencyKey) {
          const transferId =
            typeof invoice.meta?.transferId === "string"
              ? invoice.meta.transferId
              : (existingTransfer?.id ?? null);
          return { invoice: toInvoiceRecord(invoice), transferId };
        }
        throw new MerchantError("MERCHANT_INVOICE_ALREADY_PAID", "Invoice was already paid");
      }
      if (invoice.status === "voided") {
        throw new MerchantError("MERCHANT_INVOICE_NOT_PAYABLE", "Invoice was voided");
      }
      if (invoice.status === "draft") {
        throw new MerchantError(
          "MERCHANT_INVOICE_NOT_PAYABLE",
          "Invoice must be issued before it can be paid",
        );
      }
      if (invoice.status !== "issued" && invoice.status !== "processing") {
        throw new MerchantError(
          "MERCHANT_INVOICE_NOT_PAYABLE",
          "Invoice cannot be paid in its current state",
        );
      }
      if (existingTransfer) {
        if (existingTransfer.senderUserId !== userId) {
          throw new MerchantError(
            "MERCHANT_IDEMPOTENCY_CONFLICT",
            "Idempotency key was already used by another payment",
          );
        }
        if (existingTransfer.status === "completed" && invoice.status === "processing") {
          // Recovery: a previous attempt posted money but crashed before
          // marking the invoice paid.
          const [paid] = await database
            .update(invoices)
            .set({
              status: "paid",
              paidAt: now(),
              ledgerTransactionId: existingTransfer.ledgerTransactionId,
              updatedAt: now(),
              meta: {
                ...invoice.meta,
                payIdempotencyKey: idempotencyKey,
                transferId: existingTransfer.id,
              },
            })
            .where(eq(invoices.id, invoice.id))
            .returning();
          if (paid) return { invoice: toInvoiceRecord(paid), transferId: existingTransfer.id };
        }
        if (existingTransfer.status === "failed" && existingTransfer.riskDecision === "block") {
          throw new MerchantError(
            "MERCHANT_RISK_BLOCKED",
            "The payment was blocked by risk policy",
          );
        }
        if (existingTransfer.status === "held") {
          throw new MerchantError(
            "MERCHANT_RISK_HOLD",
            "Payment is held for review; funds are frozen",
          );
        }
      }

      const payerBalance = await ledger.getBalanceByOwnerCurrency(userId, invoice.currency);
      if (!payerBalance) {
        throw new MerchantError("MERCHANT_WALLET_NOT_FOUND", "Payer wallet was not found");
      }
      const payoutWallet = await resolvePayoutWallet(merchant, invoice.currency);
      const feeWalletId =
        invoice.feeMinor > 0
          ? await findSystemWallet("fee_revenue", invoice.currency, "MERCHANT_FEE_WALLET_NOT_FOUND")
          : null;

      // Anchor the attempt in a transfers row (idempotency + history),
      // then claim the invoice (issued -> processing) so a concurrent
      // payer cannot double-pay.
      let transferRow = existingTransfer;
      if (!transferRow) {
        const inserted = await database
          .insert(transfers)
          .values({
            senderUserId: userId,
            recipientUserId: merchant.ownerUserId,
            recipientIdentifier: null,
            walletFromId: payerBalance.walletId,
            walletToId: payoutWallet.id,
            currency: invoice.currency,
            amountMinor: invoice.amountMinor,
            feeMinor: invoice.feeMinor,
            netMinor: invoice.netMinor,
            status: "pending",
            note: `Invoice ${invoice.number}`,
            idempotencyKey,
            riskDecision: null,
          })
          .onConflictDoNothing({ target: transfers.idempotencyKey })
          .returning();
        transferRow = inserted[0] ?? (await findTransferByIdempotencyKey(idempotencyKey));
        if (!transferRow) {
          throw new MerchantError(
            "MERCHANT_PERSISTENCE_FAILED",
            "Invoice payment could not be started",
          );
        }
        if (transferRow.senderUserId !== userId) {
          throw new MerchantError(
            "MERCHANT_IDEMPOTENCY_CONFLICT",
            "Idempotency key was already used by another payment",
          );
        }
        if (transferRow.status === "completed") {
          // Lost a race with our own earlier attempt: settle the invoice.
          const [paid] = await database
            .update(invoices)
            .set({
              status: "paid",
              paidAt: invoice.paidAt ?? now(),
              ledgerTransactionId: transferRow.ledgerTransactionId,
              updatedAt: now(),
              meta: {
                ...invoice.meta,
                payIdempotencyKey: idempotencyKey,
                transferId: transferRow.id,
              },
            })
            .where(eq(invoices.id, invoice.id))
            .returning();
          if (paid) return { invoice: toInvoiceRecord(paid), transferId: transferRow.id };
          const current = await findInvoiceById(invoice.id);
          if (current?.status === "paid") {
            return { invoice: toInvoiceRecord(current), transferId: transferRow.id };
          }
        }
      }

      const [claimed] = await database
        .update(invoices)
        .set({
          status: "processing",
          updatedAt: now(),
          meta: {
            ...invoice.meta,
            payIdempotencyKey: idempotencyKey,
            transferId: transferRow.id,
          },
        })
        .where(and(eq(invoices.id, invoice.id), eq(invoices.status, "issued")))
        .returning();
      if (!claimed) {
        const current = await findInvoiceById(invoice.id);
        const resumable = current?.status === "processing" && payKeyOf(current) === idempotencyKey;
        if (!resumable) {
          // Another payer claimed/paid it; fail our pending attempt.
          await database
            .update(transfers)
            .set({ status: "failed", updatedAt: now() })
            .where(and(eq(transfers.id, transferRow.id), eq(transfers.status, "pending")));
          if (current?.status === "paid") {
            throw new MerchantError("MERCHANT_INVOICE_ALREADY_PAID", "Invoice was already paid");
          }
          throw new MerchantError(
            "MERCHANT_INVOICE_NOT_PAYABLE",
            "Invoice cannot be paid in its current state",
          );
        }
      }

      const revertClaim = async (): Promise<void> => {
        await database
          .update(invoices)
          .set({ status: "issued", updatedAt: now() })
          .where(and(eq(invoices.id, invoice.id), eq(invoices.status, "processing")));
      };
      const failTransfer = async (patch: Partial<typeof transfers.$inferInsert>): Promise<void> => {
        await database
          .update(transfers)
          .set({ ...patch, updatedAt: now() })
          .where(eq(transfers.id, transferRow!.id));
      };

      // Risk evaluation BEFORE any money moves. The fee/net split comes
      // from the invoice snapshot, never from the live fee schedule.
      const evaluation = await risk.evaluate({
        action: "invoice_payment",
        actorUserId: userId,
        walletId: payerBalance.walletId,
        counterpartyUserId: merchant.ownerUserId,
        currency: invoice.currency,
        amountMinor: invoice.amountMinor,
        meta: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.number,
          merchantId: merchant.id,
          transferId: transferRow.id,
          feeMinor: invoice.feeMinor,
          netMinor: invoice.netMinor,
        },
      });
      if (evaluation.decision === "block") {
        await failTransfer({ status: "failed", riskDecision: "block" });
        await revertClaim();
        await safeAudit({
          actorUserId: userId,
          action: "invoice.payment_blocked",
          entityType: "invoice",
          entityId: invoice.id,
          currency: invoice.currency,
          amountMinor: invoice.amountMinor,
          meta: { merchantId: merchant.id, transferId: transferRow.id },
        });
        throw new MerchantError("MERCHANT_RISK_BLOCKED", "The payment was blocked by risk policy", {
          meta: { decision: evaluation.decision, score: evaluation.score },
        });
      }
      if (evaluation.decision === "challenge") {
        await failTransfer({ status: "pending", riskDecision: "challenge" });
        await revertClaim();
        await safeAudit({
          actorUserId: userId,
          action: "invoice.payment_challenged",
          entityType: "invoice",
          entityId: invoice.id,
          currency: invoice.currency,
          amountMinor: invoice.amountMinor,
          meta: { merchantId: merchant.id, transferId: transferRow.id },
        });
        throw new MerchantError(
          "MERCHANT_RISK_CHALLENGE_REQUIRED",
          "Verification is required before this payment can complete",
        );
      }
      if (evaluation.decision === "hold") {
        let holdId: string | null = null;
        try {
          const hold = await ledger.createHold({
            walletId: payerBalance.walletId,
            amountMinor: invoice.amountMinor,
            currency: invoice.currency,
            reason: "risk_hold",
            idempotencyKey: `invoice-payment-hold:${invoice.id}`,
            actorUserId: userId,
          });
          holdId = hold.id;
        } catch (error) {
          await failTransfer({ status: "failed" });
          await revertClaim();
          throw mapLedgerErrorOrSelf(error);
        }
        await failTransfer({ status: "held", riskDecision: "hold" });
        await revertClaim();
        await safeAudit({
          actorUserId: userId,
          action: "invoice.payment_held",
          entityType: "invoice",
          entityId: invoice.id,
          currency: invoice.currency,
          amountMinor: invoice.amountMinor,
          meta: { merchantId: merchant.id, transferId: transferRow.id, holdId },
        });
        await notify({
          userId,
          kind: "payment.held",
          title: "Payment held",
          body: "Your invoice payment is being reviewed and the funds are frozen.",
          href: "/merchant",
          data: { invoiceId: invoice.id },
        });
        throw new MerchantError(
          "MERCHANT_RISK_HOLD",
          "Payment is held for review; funds are frozen",
        );
      }

      let postedId: string;
      try {
        const entries = [
          {
            walletId: payerBalance.walletId,
            amountMinor: -invoice.amountMinor,
            currency: invoice.currency,
          },
          {
            walletId: payoutWallet.id,
            amountMinor: invoice.netMinor,
            currency: invoice.currency,
          },
        ];
        if (invoice.feeMinor > 0 && feeWalletId) {
          entries.push({
            walletId: feeWalletId,
            amountMinor: invoice.feeMinor,
            currency: invoice.currency,
          });
        }
        const posted = await ledger.postTransaction({
          kind: "invoice_payment",
          currency: invoice.currency,
          entries,
          idempotencyKey: `invoice-payment:${invoice.id}`,
          actorUserId: userId,
          referenceType: "invoice",
          referenceId: invoice.id,
          meta: {
            merchantId: merchant.id,
            payerUserId: userId,
            feeMinor: invoice.feeMinor,
            netMinor: invoice.netMinor,
            transferId: transferRow.id,
          },
        });
        postedId = posted.id;
      } catch (error) {
        await failTransfer({ status: "failed" });
        await revertClaim();
        throw mapLedgerErrorOrSelf(error);
      }

      await database
        .update(transfers)
        .set({
          status: "completed",
          ledgerTransactionId: postedId,
          riskDecision: "allow",
          completedAt: now(),
          updatedAt: now(),
        })
        .where(eq(transfers.id, transferRow.id));

      const [paid] = await database
        .update(invoices)
        .set({
          status: "paid",
          paidAt: now(),
          ledgerTransactionId: postedId,
          updatedAt: now(),
          meta: {
            ...invoice.meta,
            payIdempotencyKey: idempotencyKey,
            transferId: transferRow.id,
          },
        })
        .where(eq(invoices.id, invoice.id))
        .returning();
      const finalInvoice = paid ?? (await findInvoiceById(invoice.id));
      if (!finalInvoice) {
        throw new MerchantError("MERCHANT_INVOICE_NOT_FOUND", "Invoice was not found");
      }

      await safeAudit({
        actorUserId: userId,
        action: "invoice.paid",
        entityType: "invoice",
        entityId: invoice.id,
        currency: invoice.currency,
        amountMinor: invoice.amountMinor,
        meta: {
          number: invoice.number,
          merchantId: merchant.id,
          transferId: transferRow.id,
          ledgerTransactionId: postedId,
          feeMinor: invoice.feeMinor,
          netMinor: invoice.netMinor,
        },
      });
      await notify({
        userId: merchant.ownerUserId,
        kind: "payment.received",
        title: "Invoice paid",
        body: `Invoice ${invoice.number} was paid: ${invoice.netMinor} ${invoice.currency} minor units settled.`,
        href: "/merchant",
        data: { invoiceId: invoice.id, transferId: transferRow.id },
      });
      await notify({
        userId,
        kind: "payment.sent",
        title: "Invoice paid",
        body: `You paid invoice ${invoice.number}: ${invoice.amountMinor} ${invoice.currency} minor units.`,
        href: "/merchant",
        data: { invoiceId: invoice.id, transferId: transferRow.id },
      });
      await publishEvent({
        id: `invoice:${invoice.id}`,
        type: "payment.completed",
        userId: merchant.ownerUserId,
        amountMinor: invoice.amountMinor,
        currency: invoice.currency,
        referenceType: "invoice",
        referenceId: invoice.id,
        paymentId: postedId,
        title: "Invoice paid",
        body: `Invoice ${invoice.number} settled net of fee.`,
        href: "/merchant",
        meta: {
          merchantId: merchant.id,
          invoiceNumber: invoice.number,
          feeMinor: invoice.feeMinor,
          netMinor: invoice.netMinor,
          transferId: transferRow.id,
        },
      });
      return { invoice: toInvoiceRecord(finalInvoice), transferId: transferRow.id };
    });
  }

  function mapLedgerErrorOrSelf(error: unknown): never {
    if (isMerchantError(error)) throw error;
    if (isLedgerError(error)) throw mapLedgerError(error);
    throw error;
  }

  // ---- Payouts --------------------------------------------------------------
  //
  // Payouts settle from the merchant payout wallet to the simulated
  // clearing wallet (the merchant's bank side) as balanced ledger
  // postings of kind `payout`; the ledger transaction row is the payout
  // record (frozen schema has no payouts table). Refunds (A07) debit the
  // merchant wallet directly, so the available balance checked here is
  // already net of refunds — payout history therefore reads net.

  async function payoutFromLedgerRow(
    row: typeof ledgerTransactions.$inferSelect,
    merchantId: string,
  ): Promise<PayoutRecord> {
    const meta = row.meta ?? {};
    const amountMinor = typeof meta.amountMinor === "number" ? meta.amountMinor : 0;
    const feeMinor = typeof meta.feeMinor === "number" ? meta.feeMinor : 0;
    const netMinor = typeof meta.netMinor === "number" ? meta.netMinor : amountMinor - feeMinor;
    return {
      id: row.id,
      merchantId,
      currency: row.currency,
      amountMinor,
      feeMinor,
      netMinor,
      status: "completed",
      createdAt: row.createdAt,
      completedAt: row.createdAt,
    };
  }

  async function findPayoutByIdempotencyKey(
    ledgerKey: string,
  ): Promise<typeof ledgerTransactions.$inferSelect | null> {
    const [row] = await database
      .select()
      .from(ledgerTransactions)
      .where(eq(ledgerTransactions.idempotencyKey, ledgerKey))
      .limit(1);
    return row ?? null;
  }

  async function requestPayout(
    actor: MerchantActor,
    input: { amountMinor: number; currency: string; idempotencyKey: string },
  ): Promise<PayoutRecord> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const merchant = await requireMerchant(userId);
      const currency = normalizeCurrencyCode(input.currency);
      assertPayoutThreshold(input.amountMinor);
      const idempotencyKey = assertIdempotencyKey(input.idempotencyKey);
      const ledgerKey = `merchant-payout:${idempotencyKey}`;

      const existing = await findPayoutByIdempotencyKey(ledgerKey);
      if (existing) {
        const meta = existing.meta ?? {};
        if (meta.merchantId !== merchant.id || meta.amountMinor !== input.amountMinor) {
          throw new MerchantError(
            "MERCHANT_IDEMPOTENCY_CONFLICT",
            "Idempotency key was already used with different details",
          );
        }
        if (existing.currency !== currency) {
          throw new MerchantError(
            "MERCHANT_IDEMPOTENCY_CONFLICT",
            "Idempotency key was already used with different details",
          );
        }
        return await payoutFromLedgerRow(existing, merchant.id);
      }

      const payoutWallet = await resolvePayoutWallet(merchant, currency);
      const clearingWalletId = await findSystemWallet(
        "clearing",
        currency,
        "MERCHANT_CLEARING_NOT_FOUND",
      );
      const balance = await ledger.getBalance(payoutWallet.id);
      if (balance.availableMinor < input.amountMinor) {
        throw new MerchantError(
          "MERCHANT_INSUFFICIENT_FUNDS",
          "Payout exceeds the available merchant balance",
        );
      }

      // Risk evaluation BEFORE money moves.
      await evaluateRisk({
        action: "payout",
        actorUserId: userId,
        walletId: payoutWallet.id,
        currency,
        amountMinor: input.amountMinor,
        meta: { merchantId: merchant.id },
      });

      const posted = await ledger.postTransaction({
        kind: "payout",
        currency,
        entries: [
          { walletId: payoutWallet.id, amountMinor: -input.amountMinor, currency },
          { walletId: clearingWalletId, amountMinor: input.amountMinor, currency },
        ],
        idempotencyKey: ledgerKey,
        actorUserId: userId,
        referenceType: "merchant_payout",
        referenceId: merchant.id,
        meta: {
          merchantId: merchant.id,
          amountMinor: input.amountMinor,
          feeMinor: 0,
          netMinor: input.amountMinor,
        },
      });

      if (!posted.replayed) {
        await safeAudit({
          actorUserId: userId,
          action: "payout.completed",
          entityType: "merchant_payout",
          entityId: posted.id,
          currency,
          amountMinor: input.amountMinor,
          meta: { merchantId: merchant.id, ledgerTransactionId: posted.id },
        });
        await notify({
          userId,
          kind: "payout.completed",
          title: "Payout completed",
          body: `Your payout of ${input.amountMinor} ${currency} minor units was sent to your simulated bank.`,
          href: "/merchant",
          data: { payoutId: posted.id },
        });
        await publishEvent({
          id: `payout:${posted.id}`,
          type: "payout.completed",
          userId,
          amountMinor: input.amountMinor,
          currency,
          referenceType: "merchant_payout",
          referenceId: merchant.id,
          paymentId: posted.id,
          title: "Payout completed",
          body: "Merchant payout settled to the simulated bank.",
          href: "/merchant",
          meta: { merchantId: merchant.id },
        });
      }
      return {
        id: posted.id,
        merchantId: merchant.id,
        currency,
        amountMinor: input.amountMinor,
        feeMinor: 0,
        netMinor: input.amountMinor,
        status: "completed",
        createdAt: posted.createdAt,
        completedAt: posted.createdAt,
      };
    });
  }

  async function listPayouts(
    actor: MerchantActor,
    input: { limit?: number; cursor?: string } = {},
  ): Promise<Page<PayoutRecord>> {
    const userId = requireActor(actor);
    return await persist(async () => {
      const merchant = await requireMerchant(userId);
      const limit = clampLimit(input.limit);
      const cursor = decodeCursor(input.cursor);
      const conditions = [
        eq(ledgerTransactions.kind, "payout"),
        eq(ledgerTransactions.referenceType, "merchant_payout"),
        sql`${ledgerTransactions.meta} ->> 'merchantId' = ${merchant.id}`,
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(ledgerTransactions.createdAt, new Date(cursor.createdAt)),
            and(
              eq(ledgerTransactions.createdAt, new Date(cursor.createdAt)),
              lt(ledgerTransactions.id, cursor.id),
            ),
          )!,
        );
      }
      const rows = await database
        .select()
        .from(ledgerTransactions)
        .where(and(...conditions))
        .orderBy(desc(ledgerTransactions.createdAt), desc(ledgerTransactions.id))
        .limit(limit + 1);
      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      const items: PayoutRecord[] = [];
      for (const row of page) {
        items.push(await payoutFromLedgerRow(row, merchant.id));
      }
      const last = page[page.length - 1];
      return {
        items,
        nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
      };
    });
  }

  return {
    getMyMerchant,
    createMerchant,
    updateMerchant,
    listProducts,
    createProduct,
    updateProduct,
    deactivateProduct,
    createInvoice,
    listInvoices,
    getInvoice,
    issueInvoice,
    voidInvoice,
    payInvoice,
    requestPayout,
    listPayouts,
  };
}

export type MerchantService = ReturnType<typeof createMerchantService>;
