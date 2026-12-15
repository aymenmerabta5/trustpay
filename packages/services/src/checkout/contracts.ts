import "server-only";

export interface CheckoutActor {
  userId: string;
  role?: string | null;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** Read-only merchant fee/payout snapshot (own port; A06 owns the service). */
export interface MerchantFeeRecord {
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
}

export interface PaymentLinkRecord {
  id: string;
  merchantId: string;
  merchantSlug: string | null;
  /** Verified merchant business name from the registry (never the QR payload). */
  merchantName: string | null;
  createdByUserId: string;
  slug: string;
  /** Shareable token: the slug itself (frozen schema has no token column). */
  token: string;
  title: string;
  description: string | null;
  currency: string;
  amountMinor: number | null;
  status: string;
  /** Encoded as the slug suffix (`-once` / `-reusable`); see pure.ts. */
  oneTime: boolean;
  successUrl: string | null;
  cancelUrl: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePaymentLinkInput {
  title: string;
  description?: string;
  amountMinor?: number;
  currency: string;
  slug?: string;
  successUrl?: string;
  cancelUrl?: string;
  expiresAt?: Date;
  /** Additive: merchant id or slug; defaults to the caller's own merchant. */
  merchantId?: string;
  /** Additive: one-time link (consumed after first completion). */
  oneTime?: boolean;
}

export interface UpdatePaymentLinkInput {
  title?: string;
  description?: string;
  amountMinor?: number | null;
  status?: string;
  /** Additive: flip one-time/reusable (renames the slug suffix). */
  oneTime?: boolean;
  successUrl?: string;
  cancelUrl?: string;
  expiresAt?: Date | null;
}

/** Customer-safe QR verification snapshot stored on a checkout session. */
export interface QrVerificationRecord {
  /** Merchant name from the TrustPay registry, never from the QR payload. */
  merchantName: string | null;
  merchantTrusted: boolean;
  isDynamic: boolean;
  boundAmountDzd: number | null;
  currency: string | null;
  hardRejects: string[];
  warnings: string[];
  reasonCodes: string[];
}

export interface CheckoutSessionRecord {
  id: string;
  paymentLinkId: string | null;
  merchantId: string;
  merchantSlug: string | null;
  payerUserId: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  status: string;
  expiresAt: Date;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  ledgerTransactionId: string | null;
  transferId: string | null;
  /** Purchase invoice created on completion (meta snapshot). */
  invoiceId: string | null;
  /** Guest payer email captured for the invoice/account prompt (meta). */
  guestEmail: string | null;
  /** Last risk decision intent recorded in meta (allow|challenge|hold|block). */
  riskDecision: string | null;
  holdId: string | null;
  /** Server-issued step-up challenge id when the session is challenged. */
  challengeId: string | null;
  challengeRequired: boolean;
  /** QR integrity/merchant verification when a payload was supplied. */
  qrVerification: QrVerificationRecord | null;
}

/** Optional QR evidence accepted by the customer payment flow. */
export interface CheckoutQrInput {
  /** Raw EMVCo merchant-presented payload scanned or pasted by the payer. */
  qrPayload?: string;
  qrSource?: "camera" | "gallery" | "url";
  /** Merchant name printed next to the code. */
  printedMerchantName?: string;
  /** The customer explicitly confirmed a printed-name mismatch. */
  merchantNameConfirmed?: boolean;
}

export interface CreateCheckoutSessionInput extends CheckoutQrInput {
  /** Merchant id or slug. Required unless a payment link resolves it. */
  merchantId?: string;
  /** Payment link id or slug/token. */
  paymentLinkId?: string;
  /** Additive alias for `paymentLinkId` (token from `/pay/[token]`). */
  paymentLinkToken?: string;
  amountMinor?: number;
  currency: string;
  idempotencyKey?: string;
  expiresInMinutes?: number;
  meta?: Readonly<Record<string, string | number | boolean | null>>;
  /** Additive: guest payer email, shown as an account-prompt/invoice email. */
  guestEmail?: string;
}

export interface PayCheckoutSessionInput extends CheckoutQrInput {
  sessionId: string;
  idempotencyKey: string;
  /** Server-issued challenge id returned when the payment was challenged. */
  challengeId?: string;
  /** One-time OTP for that challenge; verified and consumed server-side. */
  otpCode?: string;
  /** Additive: guest payer email captured before account creation. */
  guestEmail?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Read-only QR verification against a payment link (no session, no money). */
export interface VerifyCheckoutQrInput extends CheckoutQrInput {
  /** Payment link id, slug or token. */
  paymentLinkId: string;
  /** Amount chosen by the payer for an open-amount link, in minor units. */
  amountMinor?: number;
}

export interface VerifyCheckoutQrResult {
  ok: boolean;
  /** Verified merchant name from the registry; null when unverified. */
  merchantName: string | null;
  merchantTrusted: boolean;
  amountMinor: number;
  currency: string;
  isDynamic: boolean;
  boundAmountDzd: number | null;
  warnings: string[];
  hardRejects: string[];
  reasonCodes: string[];
}

export interface PayCheckoutResult {
  session: CheckoutSessionRecord;
  transferId: string | null;
  ledgerTransactionId: string | null;
  invoiceId: string | null;
}

/** Purchase invoice created by a completed checkout (buyer view data). */
export interface CheckoutInvoiceRecord {
  id: string;
  merchantId: string;
  merchantSlug: string | null;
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
  checkoutSessionId: string | null;
  createdAt: Date;
}
