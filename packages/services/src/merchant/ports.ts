import "server-only";

import type { PaymentDomainEvent } from "../developer/contracts";
import type { AuditPort, LedgerPort, RiskPort, WalletBalance } from "../ledger/index";
import type {
  CreateInvoiceInput,
  CreateMerchantInput,
  CreateProductInput,
  InvoiceRecord,
  MerchantActor,
  MerchantRecord,
  Page,
  PageInput,
  PayInvoiceResult,
  PayoutRecord,
  ProductRecord,
  RequestPayoutInput,
  UpdateMerchantInput,
  UpdateProductInput,
} from "./contracts";

export type { AuditPort, RiskPort };

/** Ledger surface the merchant service needs (core port + service extras). */
export interface MerchantLedgerPort extends LedgerPort, AuditPort {
  getBalanceByOwnerCurrency(
    userId: string,
    currency: string,
    kind?: string,
  ): Promise<WalletBalance | null>;
}

export interface CheckoutSessionSnapshot {
  id: string;
  merchantId: string;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  status: string;
}

/**
 * Read-only directory over other slices' tables (system wallets, users,
 * A05 checkout sessions, storage objects). Implemented with Drizzle in
 * adapters.ts; no other slice's service is imported.
 *
 * Logo/image note: the frozen `merchants`/`products` schemas have no
 * logo/image columns, so image keys are derived from `stored_objects`
 * rows owned by the merchant owner (`merchant-logos/<ownerUserId>/…`
 * for logos, `product-images/<ownerUserId>/<productId>/…` for product
 * images). The storage object row is the source of truth.
 */
export interface MerchantDirectoryPort {
  findSystemWalletId(systemKind: string, currency: string): Promise<string | null>;
  /** Read-only view of an A05 checkout session for invoice tying. */
  getCheckoutSession(sessionId: string): Promise<CheckoutSessionSnapshot | null>;
  findUserByEmail(email: string): Promise<{ userId: string; email: string } | null>;
  userExists(userId: string): Promise<boolean>;
  /** True when the user account is banned/suspended. */
  isUserBlocked(userId: string): Promise<boolean>;
  /** True when a ready storage object with this key is owned by the user. */
  hasOwnedStorageObject(ownerUserId: string, storageKey: string): Promise<boolean>;
  /** Most recent owned storage key under a prefix, or null. */
  findLatestStorageKey(ownerUserId: string, prefix: string): Promise<string | null>;
}

export interface MerchantNotificationInput {
  userId: string;
  kind: string;
  title: string;
  body: string;
  href?: string;
  data?: Readonly<Record<string, string | number | boolean | null>>;
}

/** Best-effort notification publishing; must never fail money movement. */
export interface MerchantNotifierPort {
  publishToUser(input: MerchantNotificationInput): Promise<void>;
}

/**
 * Best-effort developer fan-out (A11 `publishPaymentEvent`): signed
 * webhook deliveries + inbox/email for payment/payout events. Called
 * only after money commits; failures are swallowed by the service.
 */
export interface MerchantPaymentEventPort {
  publish(event: PaymentDomainEvent): Promise<void>;
}

export interface MerchantPort {
  getMyMerchant(actor: MerchantActor): Promise<MerchantRecord | null>;
  createMerchant(actor: MerchantActor, input: CreateMerchantInput): Promise<MerchantRecord>;
  updateMerchant(actor: MerchantActor, input: UpdateMerchantInput): Promise<MerchantRecord>;
  listProducts(actor: MerchantActor, input?: PageInput): Promise<Page<ProductRecord>>;
  createProduct(actor: MerchantActor, input: CreateProductInput): Promise<ProductRecord>;
  updateProduct(actor: MerchantActor, input: UpdateProductInput): Promise<ProductRecord>;
  deactivateProduct(actor: MerchantActor, input: { productId: string }): Promise<ProductRecord>;
  createInvoice(actor: MerchantActor, input: CreateInvoiceInput): Promise<InvoiceRecord>;
  listInvoices(
    actor: MerchantActor,
    input?: PageInput & { status?: string },
  ): Promise<Page<InvoiceRecord>>;
  getInvoice(actor: MerchantActor, input: { invoiceId: string }): Promise<InvoiceRecord>;
  issueInvoice(actor: MerchantActor, input: { invoiceId: string }): Promise<InvoiceRecord>;
  voidInvoice(
    actor: MerchantActor,
    input: { invoiceId: string; reason?: string },
  ): Promise<InvoiceRecord>;
  payInvoice(
    actor: MerchantActor,
    input: { invoiceId: string; idempotencyKey: string },
  ): Promise<PayInvoiceResult>;
  requestPayout(actor: MerchantActor, input: RequestPayoutInput): Promise<PayoutRecord>;
  listPayouts(actor: MerchantActor, input?: PageInput): Promise<Page<PayoutRecord>>;
}
