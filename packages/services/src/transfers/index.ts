import "server-only";

export {
  createTransfersService,
  createTransfersServiceForRequest,
  type TransfersService,
  type TransfersServiceDependencies,
} from "./service";
export { createDrizzleTransferDirectory, createTransferNotifier } from "./adapters";
export { TransferError, TRANSFER_ERROR_CODES, isTransferError } from "./errors";
export type { TransferErrorCode } from "./errors";
export {
  TRANSFER_FEE_POLICY,
  SIMULATED_FX_RATES,
  PAYMENT_REQUEST_DEFAULT_EXPIRY_DAYS,
  computeTransferFee,
  convertFxMinor,
  normalizeRecipientIdentifier,
  normalizeCurrencyCode,
  assertPositiveAmountMinor,
} from "./pure";
export type {
  TransferFeeQuote,
  NormalizedRecipientIdentifier,
  RecipientIdentifierKind,
} from "./pure";
export type {
  CreatePaymentRequestInput,
  PayPaymentRequestInput,
  PayPaymentRequestResult,
  PaymentRequestRecord,
  SendTransferInput,
  SendTransferResult,
  TransferActor,
  TransferRecord,
} from "./contracts";
export type {
  ResolvedRecipient,
  TransferDirectoryPort,
  TransferLedgerPort,
  TransferNotifierPort,
  TransferNotificationInput,
} from "./ports";
