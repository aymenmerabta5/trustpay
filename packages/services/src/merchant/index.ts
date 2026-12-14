import "server-only";

export {
  createMerchantService,
  type MerchantService,
  type MerchantServiceDependencies,
} from "./service";
export {
  createDrizzleMerchantDirectory,
  createMerchantNotifier,
  createMerchantPaymentEventPublisher,
} from "./adapters";
export { MerchantError, MERCHANT_ERROR_CODES, isMerchantError } from "./errors";
export type { MerchantErrorCode } from "./errors";
export {
  MERCHANT_FEE_POLICY,
  computeMerchantFee,
  computeSettlement,
  isAbovePayoutThreshold,
  assertPayoutThreshold,
  assertPositiveAmountMinor,
  assertNonNegativeIntegerMinor,
  validateFeeSchedule,
  normalizeCurrencyCode,
  normalizeMerchantSlug,
  invoiceNumberForSequence,
  productPaymentLinkSlug,
} from "./pure";
export type { MerchantFeeQuote } from "./pure";
export type {
  CreateInvoiceInput,
  CreateMerchantInput,
  CreateProductInput,
  InvoiceLineItemInput,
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
export type {
  AuditPort,
  CheckoutSessionSnapshot,
  MerchantDirectoryPort,
  MerchantLedgerPort,
  MerchantNotifierPort,
  MerchantPaymentEventPort,
  MerchantPort,
  RiskPort,
} from "./ports";
