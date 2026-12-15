import { oc } from "@orpc/contract";
import {
  openDisputeInputSchema,
  openDisputeOutputSchema,
  listDisputesInputSchema,
  listDisputesOutputSchema,
  getDisputeInputSchema,
  getDisputeOutputSchema,
  exportDisputeAuditInputSchema,
  exportDisputeAuditOutputSchema,
  submitEvidenceInputSchema,
  submitEvidenceOutputSchema,
  addDisputeMessageInputSchema,
  addDisputeMessageOutputSchema,
  escalateDisputeInputSchema,
  escalateDisputeOutputSchema,
  withdrawDisputeInputSchema,
  withdrawDisputeOutputSchema,
  resolveDisputeInputSchema,
  resolveDisputeOutputSchema,
  listDisputeEventsInputSchema,
  listDisputeEventsOutputSchema,
  disputeMetricsInputSchema,
  disputeMetricsOutputSchema,
} from "./schemas";

const disputesContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const disputesContract = {
  openDispute: oc
    .route({ method: "POST", path: "/payments/disputes" })
    .errors(disputesContractErrors)
    .input(openDisputeInputSchema)
    .output(openDisputeOutputSchema),
  listDisputes: oc
    .route({ method: "GET", path: "/payments/disputes" })
    .errors(disputesContractErrors)
    .input(listDisputesInputSchema)
    .output(listDisputesOutputSchema),
  /** Admin KPI analytics; declared before the `{disputeId}` route it shadows. */
  getDisputeMetrics: oc
    .route({ method: "GET", path: "/payments/disputes/metrics" })
    .errors(disputesContractErrors)
    .input(disputeMetricsInputSchema)
    .output(disputeMetricsOutputSchema),
  getDispute: oc
    .route({ method: "GET", path: "/payments/disputes/{disputeId}" })
    .errors(disputesContractErrors)
    .input(getDisputeInputSchema)
    .output(getDisputeOutputSchema),
  submitEvidence: oc
    .route({ method: "POST", path: "/payments/disputes/{disputeId}/evidence" })
    .errors(disputesContractErrors)
    .input(submitEvidenceInputSchema)
    .output(submitEvidenceOutputSchema),
  addDisputeMessage: oc
    .route({ method: "POST", path: "/payments/disputes/{disputeId}/messages" })
    .errors(disputesContractErrors)
    .input(addDisputeMessageInputSchema)
    .output(addDisputeMessageOutputSchema),
  escalateDispute: oc
    .route({ method: "POST", path: "/payments/disputes/{disputeId}/escalate" })
    .errors(disputesContractErrors)
    .input(escalateDisputeInputSchema)
    .output(escalateDisputeOutputSchema),
  withdrawDispute: oc
    .route({ method: "POST", path: "/payments/disputes/{disputeId}/withdraw" })
    .errors(disputesContractErrors)
    .input(withdrawDisputeInputSchema)
    .output(withdrawDisputeOutputSchema),
  resolveDispute: oc
    .route({ method: "POST", path: "/payments/disputes/{disputeId}/resolve" })
    .errors(disputesContractErrors)
    .input(resolveDisputeInputSchema)
    .output(resolveDisputeOutputSchema),
  listDisputeEvents: oc
    .route({ method: "GET", path: "/payments/disputes/{disputeId}/events" })
    .errors(disputesContractErrors)
    .input(listDisputeEventsInputSchema)
    .output(listDisputeEventsOutputSchema),
  exportDisputeAudit: oc
    .route({ method: "GET", path: "/payments/disputes/{disputeId}/audit-view" })
    .errors(disputesContractErrors)
    .input(exportDisputeAuditInputSchema)
    .output(exportDisputeAuditOutputSchema),
};
