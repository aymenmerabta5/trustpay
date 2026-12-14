/**
 * Pure presentation helpers for the mobile disputes feature. Remote
 * state lives in queries.ts; form/workflow state lives in use-*.ts hooks.
 */

export interface DisputeItem {
  id: string;
  transferId: string | null;
  checkoutSessionId: string | null;
  invoiceId: string | null;
  merchantId: string | null;
  openedByUserId: string;
  againstUserId: string | null;
  currency: string;
  amountMinor: number;
  reasonCode: string;
  status: string;
  resolution: string | null;
  resolutionNote: string | null;
  dueAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface DisputeEventItem {
  id: string;
  disputeId: string;
  actorUserId: string | null;
  actorKind: string;
  eventType: string;
  body: string;
  evidenceUrl: string | null;
  createdAt: string;
}

/** Minimal completed-payment shape used by the open-dispute picker. */
export interface CompletedPaymentItem {
  id: string;
  currency: string;
  amountMinor: number;
  createdAt: string;
  completedAt: string | null;
  note: string | null;
}

export const DISPUTE_REASON_CODES = [
  "product_not_received",
  "not_as_described",
  "fraud",
  "duplicate",
  "credit_not_processed",
  "other",
] as const;

const CURRENCY_EXPONENTS: Record<string, number> = { USD: 2, EUR: 2, MAD: 2 };

export function exponentForCurrency(currency: string): number {
  return CURRENCY_EXPONENTS[currency.trim().toUpperCase()] ?? 2;
}

export function formatMinor(amountMinor: number, currency: string): string {
  const exponent = exponentForCurrency(currency);
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountMinor / 10 ** exponent);
}

/** Extracts the machine error code from an oRPC client error, if present. */
export function machineErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const data = (error as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) return null;
  const code = (data as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

export function newIdempotencyKey(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`.slice(0, 128);
}

export function isDisputeOpen(status: string): boolean {
  return status === "open" || status === "under_review";
}

/** Typed view contracts consumed by focused components (pure types). */
export interface OpenDisputeFormValues {
  transferId: string;
  selectPayment(transferId: string): void;
  reasonCode: string;
  cycleReason(): void;
  reasonLabel: string;
  details: string;
  setDetails(value: string): void;
  selectedAmountLabel: string | null;
}

export interface OpenDisputeFlow {
  pending: boolean;
  displayedError: string | null;
  createdId: string | null;
  canSubmit: boolean;
  submit(): void;
  openCreated(): void;
}

export interface DisputeListView {
  items: DisputeItem[];
  loading: boolean;
  error: string | null;
  openDispute(disputeId: string): void;
}

export interface DisputeTimelineView {
  items: DisputeEventItem[];
  loading: boolean;
  error: string | null;
}

export interface EvidenceFormValues {
  body: string;
  setBody(value: string): void;
  evidenceUrl: string;
  setEvidenceUrl(value: string): void;
}

export interface MessageFormValues {
  body: string;
  setBody(value: string): void;
}

export interface DisputeDetailFlow {
  pending: boolean;
  displayedError: string | null;
  notice: string | null;
  canContribute: boolean;
  canEscalate: boolean;
  submitEvidence(): void;
  submitMessage(): void;
  escalate(): void;
}
