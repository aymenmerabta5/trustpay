import { oc } from "@orpc/contract";
import {
  requestRefundInputSchema,
  requestRefundOutputSchema,
  listRefundsInputSchema,
  listRefundsOutputSchema,
  getRefundInputSchema,
  getRefundOutputSchema,
  approveRefundInputSchema,
  approveRefundOutputSchema,
  rejectRefundInputSchema,
  rejectRefundOutputSchema,
  createRecurringInputSchema,
  createRecurringOutputSchema,
  listRecurringInputSchema,
  listRecurringOutputSchema,
  getRecurringInputSchema,
  getRecurringOutputSchema,
  pauseRecurringInputSchema,
  pauseRecurringOutputSchema,
  resumeRecurringInputSchema,
  resumeRecurringOutputSchema,
  cancelRecurringInputSchema,
  cancelRecurringOutputSchema,
} from "./schemas";

const lifecycleContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const refundsContract = {
  requestRefund: oc
    .route({ method: "POST", path: "/payments/refunds" })
    .errors(lifecycleContractErrors)
    .input(requestRefundInputSchema)
    .output(requestRefundOutputSchema),
  listRefunds: oc
    .route({ method: "GET", path: "/payments/refunds" })
    .errors(lifecycleContractErrors)
    .input(listRefundsInputSchema)
    .output(listRefundsOutputSchema),
  getRefund: oc
    .route({ method: "GET", path: "/payments/refunds/{refundId}" })
    .errors(lifecycleContractErrors)
    .input(getRefundInputSchema)
    .output(getRefundOutputSchema),
  approveRefund: oc
    .route({ method: "POST", path: "/payments/refunds/{refundId}/approve" })
    .errors(lifecycleContractErrors)
    .input(approveRefundInputSchema)
    .output(approveRefundOutputSchema),
  rejectRefund: oc
    .route({ method: "POST", path: "/payments/refunds/{refundId}/reject" })
    .errors(lifecycleContractErrors)
    .input(rejectRefundInputSchema)
    .output(rejectRefundOutputSchema),
};

export const recurringContract = {
  createRecurring: oc
    .route({ method: "POST", path: "/payments/recurring" })
    .errors(lifecycleContractErrors)
    .input(createRecurringInputSchema)
    .output(createRecurringOutputSchema),
  listRecurring: oc
    .route({ method: "GET", path: "/payments/recurring" })
    .errors(lifecycleContractErrors)
    .input(listRecurringInputSchema)
    .output(listRecurringOutputSchema),
  getRecurring: oc
    .route({ method: "GET", path: "/payments/recurring/{recurringId}" })
    .errors(lifecycleContractErrors)
    .input(getRecurringInputSchema)
    .output(getRecurringOutputSchema),
  pauseRecurring: oc
    .route({ method: "POST", path: "/payments/recurring/{recurringId}/pause" })
    .errors(lifecycleContractErrors)
    .input(pauseRecurringInputSchema)
    .output(pauseRecurringOutputSchema),
  resumeRecurring: oc
    .route({ method: "POST", path: "/payments/recurring/{recurringId}/resume" })
    .errors(lifecycleContractErrors)
    .input(resumeRecurringInputSchema)
    .output(resumeRecurringOutputSchema),
  cancelRecurring: oc
    .route({ method: "POST", path: "/payments/recurring/{recurringId}/cancel" })
    .errors(lifecycleContractErrors)
    .input(cancelRecurringInputSchema)
    .output(cancelRecurringOutputSchema),
};
