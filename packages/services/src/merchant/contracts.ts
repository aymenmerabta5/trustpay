import "server-only";

export interface MerchantActor {
  userId: string;
  role?: string | null;
}

export interface PageInput {
  limit?: number;
  cursor?: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface MerchantRecord {
  id: string;
  ownerUserId: string;
  businessName: string;
  slug: string;
  email: string;
  currency: string;
  status: string;
  feeBps: number;
  feeFixedMinor: number;
  payoutWalletId: string | null;
  /**
   * Storage key of the merchant logo, derived from `stored_objects`
   * (frozen merchants schema has no logo column; see adapters).
   */
  logoStorageKey: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateMerchantInput {
  businessName: string;
  slug: string;
  email: string;
  currency?: string;
  /** Optional storage key for the business logo (owner-scoped, validated). */
  logoStorageKey?: string;
}

export interface UpdateMerchantInput {
  businessName?: string;
  email?: string;
  feeBps?: number;
  feeFixedMinor?: number;
  logoStorageKey?: string;
}

export interface ProductRecord {
  id: string;
  merchantId: string;
  name: string;
  description: string | null;
  sku: string | null;
  currency: string;
  priceMinor: number;
  /** active = sellable/in stock; inactive/archived = not sellable. */
  status: string;
  /** A05 payment link minted for this product, when present. */
  paymentLinkId: string | null;
  paymentLinkSlug: string | null;
  /** Storage key of the product image, derived from `stored_objects`. */
  imageStorageKey: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateProductInput {
  name: string;
  description?: string;
  sku?: string;
  currency: string;
  priceMinor: number;
}

export interface UpdateProductInput {
  productId: string;
  name?: string;
  description?: string;
  priceMinor?: number;
  status?: "active" | "inactive" | "archived";
  imageStorageKey?: string;
}

export interface InvoiceLineItemInput {
  productId?: string;
  name: string;
  quantity: number;
  unitPriceMinor: number;
}

export interface CreateInvoiceInput {
  payerUserId?: string;
  payerEmail?: string;
  /** Product snapshot source; stored in invoice meta, never re-priced later. */
  productId?: string;
  /** Existing A05 checkout session this invoice is tied to (read-only check). */
  checkoutSessionId?: string;
  /** When given, line totals must sum exactly to `amountMinor`. */
  lineItems?: InvoiceLineItemInput[];
  currency: string;
  amountMinor: number;
  taxMinor?: number;
  dueAt?: Date | string;
  idempotencyKey?: string;
  meta?: Readonly<Record<string, string | number | boolean | null>>;
}

export interface InvoiceRecord {
  id: string;
  merchantId: string;
  payerUserId: string | null;
  payerEmail: string | null;
  number: string;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  taxMinor: number;
  status: string;
  dueAt: Date | null;
  paidAt: Date | null;
  ledgerTransactionId: string | null;
  /** Line-item/product/checkout snapshots plus caller metadata. */
  meta: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface PayInvoiceResult {
  invoice: InvoiceRecord;
  transferId: string | null;
}

export interface RequestPayoutInput {
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
}

export interface PayoutRecord {
  /** Ledger transaction id of the settled payout posting. */
  id: string;
  merchantId: string;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  status: string;
  createdAt: Date;
  completedAt: Date | null;
}
