/**
 * Pure presentation helpers for the mobile transfers feature. Remote
 * state lives in queries.ts; form/workflow state in use-*.ts hooks.
 */

export interface TransferItem {
  id: string;
  senderUserId: string;
  recipientUserId: string;
  recipientIdentifier: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  status: string;
  note: string | null;
  idempotencyKey: string;
  ledgerTransactionId: string | null;
  riskDecision: string | null;
  createdAt: string;
  completedAt: string | null;
  challengeRequired?: boolean;
  holdId?: string | null;
}

export interface PaymentRequestItem {
  id: string;
  requesterUserId: string;
  payerUserId: string | null;
  payerIdentifier: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  note: string | null;
  status: string;
  expiresAt: string | null;
  paidTransferId: string | null;
  createdAt: string;
  token?: string;
}

export const SUPPORTED_CURRENCIES = ["DZD", "USD", "EUR", "MAD"] as const;

const CURRENCY_EXPONENTS: Record<string, number> = { USD: 2, EUR: 2, MAD: 2 };

export function exponentForCurrency(currency: string): number {
  return CURRENCY_EXPONENTS[currency.trim().toUpperCase()] ?? 2;
}

/**
 * Normalises what an Arabic-locale numeric keyboard can emit (Arabic-Indic
 * digits, the Arabic decimal separator and grouping marks) plus the French
 * comma, so `parseAmountToMinor` accepts the same value the user sees.
 */
function normalizeAmountInput(value: string): string {
  return value
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => {
      const code = digit.charCodeAt(0);
      return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
    })
    .replace(/\u066B/g, ".")
    .replace(/\u066C/g, "")
    .replace(/\s/g, "")
    .replace(",", ".");
}

export function parseAmountToMinor(value: string, currency: string): number | null {
  const trimmed = normalizeAmountInput(value);
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const exponent = exponentForCurrency(currency);
  const [whole = "0", fraction = ""] = trimmed.split(".");
  if (fraction.length > exponent) return null;
  const minor =
    Number.parseInt(whole, 10) * 10 ** exponent +
    (fraction ? Number.parseInt(fraction.padEnd(exponent, "0"), 10) : 0);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function formatMinor(amountMinor: number, currency: string): string {
  const exponent = exponentForCurrency(currency);
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountMinor / 10 ** exponent);
}

const KNOWN_STATUSES = new Set([
  "pending",
  "completed",
  "failed",
  "held",
  "cancelled",
  "paid",
  "declined",
  "expired",
]);

/** Translation key (`status.*`) for a known status, or null to show the raw value. */
export function statusTranslationKey(status: string): string | null {
  const normalized = status.trim().toLowerCase();
  return KNOWN_STATUSES.has(normalized) ? `status.${normalized}` : null;
}

export function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function machineErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const data = (error as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) return null;
  const code = (data as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

const TRANSFER_ERROR_KEYS: Record<string, string> = {
  TRANSFER_SELF_TRANSFER: "selfTransfer",
  TRANSFER_RECIPIENT_NOT_FOUND: "recipientNotFound",
  TRANSFER_RECIPIENT_BLOCKED: "recipientBlocked",
  TRANSFER_INSUFFICIENT_FUNDS: "insufficientFunds",
  TRANSFER_RISK_BLOCKED: "riskBlocked",
  TRANSFER_CHALLENGE_REQUIRED: "challengeRequired",
  TRANSFER_PAYMENT_HELD: "paymentHeld",
  TRANSFER_INVALID_AMOUNT: "invalidAmount",
};

/** Message key for a machine error code, or null when it has no specific copy. */
export function transferErrorKey(code: string | null): string | null {
  return code ? (TRANSFER_ERROR_KEYS[code] ?? null) : null;
}

/** Escrow holds are only offered for same-currency sends. */
export function escrowAllowed(currency: string, recipientCurrency: string): boolean {
  return recipientCurrency === "same" || recipientCurrency === currency;
}

/** Translation key for the send flow's primary error, or null when there is none. */
export function sendErrorKey(input: {
  amountInvalid: boolean;
  recipientInvalid: boolean;
  errorKey: string | null;
  hasError: boolean;
}): string | null {
  if (input.amountInvalid) return "errors.invalidAmount";
  if (input.recipientInvalid) return "errors.recipientRequired";
  if (input.errorKey) return `errors.${input.errorKey}`;
  return input.hasError ? "errors.generic" : null;
}

/** Typed view contracts consumed by focused components (pure types). */
export interface SendFormValues {
  recipientIdentifier: string;
  setRecipientIdentifier(value: string): void;
  amount: string;
  setAmount(value: string): void;
  currency: string;
  setCurrency(value: string): void;
  recipientCurrency: string;
  setRecipientCurrency(value: string): void;
  note: string;
  setNote(value: string): void;
  escrowHold: boolean;
  setEscrowHold(value: boolean): void;
  amountMinor: number | null;
  isCrossCurrency: boolean;
  formattedAmount: string | null;
}

export interface SendFlow {
  step: "details" | "review" | "done";
  result: TransferItem | null;
  challengeOpen: boolean;
  pending: boolean;
  displayedError: string | null;
  review(): void;
  back(): void;
  submit(): void;
  completeChallenge(): void;
  cancelChallenge(): void;
  sendAnother(): void;
}

export interface TransferHistoryView {
  items: TransferItem[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh(): void;
  cancelTransfer(transferId: string): void;
  confirmTransfer(transferId: string): void;
}

export interface RequestFormValues {
  payerIdentifier: string;
  setPayerIdentifier(value: string): void;
  amount: string;
  setAmount(value: string): void;
  currency: string;
  setCurrency(value: string): void;
  note: string;
  setNote(value: string): void;
  expiryDays: string;
  setExpiryDays(value: string): void;
}

export interface RequestCreatedView {
  request: PaymentRequestItem | null;
  shareLink: string | null;
}

export interface RequestListsView {
  outgoing: PaymentRequestItem[];
  incoming: PaymentRequestItem[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh(): void;
}

export interface PaymentRequestView {
  request: PaymentRequestItem | null;
  loading: boolean;
  refreshing: boolean;
  loadError: string | null;
  canRetry: boolean;
  pending: boolean;
  challengeOpen: boolean;
  displayedError: string | null;
  pay(): void;
  decline(): void;
  completeChallenge(): void;
  cancelChallenge(): void;
  retry(): void;
}

export interface RequestFlowView {
  pending: boolean;
  displayedError: string | null;
  challengeOpen: boolean;
}

export interface RequestActionsView {
  create(): void;
  pay(requestId: string): void;
  decline(requestId: string): void;
  cancelRequest(requestId: string): void;
  completeChallenge(): void;
  cancelChallenge(): void;
}

export function newIdempotencyKey(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`.slice(0, 128);
}
