import { oc } from "@orpc/contract";
import {
  analystCaseInputSchema,
  analystCasePageSchema,
  analystCaseSchema,
  checkPaymentInputSchema,
  createLegalHoldInputSchema,
  createLegalHoldOutputSchema,
  currencyInputSchema,
  customerFraudReportSchema,
  dailyLimitStatusSchema,
  emptyInputSchema,
  freezeAccountInputSchema,
  freezeAccountOutputSchema,
  legalHoldSchema,
  listAnalystCasesInputSchema,
  listLegalHoldsInputSchema,
  receiptVerificationSchema,
  releaseLegalHoldInputSchema,
  releaseLegalHoldOutputSchema,
  reportFraudInputSchema,
  reportFraudOutputSchema,
  retentionSweepResultSchema,
  runRetentionSweepInputSchema,
  safetyOverviewSchema,
  setMerchantTrustedInputSchema,
  setMerchantTrustedOutputSchema,
  trustedMerchantSchema,
  verifyReceiptInputSchema,
} from "./schemas";

const safetyContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

/**
 * Customer-protection and privacy-enforcement surface. Mounted under
 * `payments.profiles.safety`; paths stay under `/payments/safety`.
 */
export const safetyContract = {
  getOverview: oc
    .route({ method: "GET", path: "/payments/safety/overview" })
    .errors(safetyContractErrors)
    .input(emptyInputSchema)
    .output(safetyOverviewSchema),
  getDailyLimit: oc
    .route({ method: "GET", path: "/payments/safety/limits" })
    .errors(safetyContractErrors)
    .input(currencyInputSchema)
    .output(dailyLimitStatusSchema),
  checkPayment: oc
    .route({ method: "POST", path: "/payments/safety/limits/check" })
    .errors(safetyContractErrors)
    .input(checkPaymentInputSchema)
    .output(dailyLimitStatusSchema),
  listTrustedMerchants: oc
    .route({ method: "GET", path: "/payments/safety/trusted-merchants" })
    .errors(safetyContractErrors)
    .input(emptyInputSchema)
    .output(trustedMerchantSchema.array()),
  setMerchantTrusted: oc
    .route({ method: "POST", path: "/payments/safety/trusted-merchants" })
    .errors(safetyContractErrors)
    .input(setMerchantTrustedInputSchema)
    .output(setMerchantTrustedOutputSchema),
  freezeAccount: oc
    .route({ method: "POST", path: "/payments/safety/freeze" })
    .errors(safetyContractErrors)
    .input(freezeAccountInputSchema)
    .output(freezeAccountOutputSchema),
  reportFraud: oc
    .route({ method: "POST", path: "/payments/safety/reports" })
    .errors(safetyContractErrors)
    .input(reportFraudInputSchema)
    .output(reportFraudOutputSchema),
  listMyFraudReports: oc
    .route({ method: "GET", path: "/payments/safety/reports" })
    .errors(safetyContractErrors)
    .input(emptyInputSchema)
    .output(customerFraudReportSchema.array()),
  verifyReceipt: oc
    .route({ method: "POST", path: "/payments/safety/receipts/verify" })
    .errors(safetyContractErrors)
    .input(verifyReceiptInputSchema)
    .output(receiptVerificationSchema),
  analyst: {
    listCases: oc
      .route({ method: "GET", path: "/payments/safety/analyst/cases" })
      .errors(safetyContractErrors)
      .input(listAnalystCasesInputSchema)
      .output(analystCasePageSchema),
    getCase: oc
      .route({ method: "GET", path: "/payments/safety/analyst/cases/{queueId}" })
      .errors(safetyContractErrors)
      .input(analystCaseInputSchema)
      .output(analystCaseSchema),
  },
  privacy: {
    listHolds: oc
      .route({ method: "GET", path: "/payments/safety/privacy/holds" })
      .errors(safetyContractErrors)
      .input(listLegalHoldsInputSchema)
      .output(legalHoldSchema.array()),
    runRetentionSweep: oc
      .route({ method: "POST", path: "/payments/safety/privacy/retention-sweep" })
      .errors(safetyContractErrors)
      .input(runRetentionSweepInputSchema)
      .output(retentionSweepResultSchema),
    createLegalHold: oc
      .route({ method: "POST", path: "/payments/safety/privacy/holds" })
      .errors(safetyContractErrors)
      .input(createLegalHoldInputSchema)
      .output(createLegalHoldOutputSchema),
    releaseLegalHold: oc
      .route({ method: "POST", path: "/payments/safety/privacy/holds/release" })
      .errors(safetyContractErrors)
      .input(releaseLegalHoldInputSchema)
      .output(releaseLegalHoldOutputSchema),
  },
};
