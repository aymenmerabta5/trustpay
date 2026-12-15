import { oc } from "@orpc/contract";
import {
  agentRunIdInputSchema,
  approveActionInputSchema,
  cancelAgentRunInputSchema,
  denyActionInputSchema,
  emptyInputSchema,
  listAgentRunsInputSchema,
  listApprovalsInputSchema,
  listControlEventsInputSchema,
  requestTier2InputSchema,
  revokeActionInputSchema,
  riskAgentActionDtoSchema,
  riskAgentActionPageSchema,
  riskAgentRunDetailDtoSchema,
  riskAgentRunDtoSchema,
  riskAgentRunPageSchema,
  riskControlEventPageSchema,
  riskControlStateDtoSchema,
  riskNextActionListSchema,
  startTier3SweepInputSchema,
  updateControlStateInputSchema,
} from "./schemas";

const riskControlContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  TOO_MANY_REQUESTS: { message: "The risk control budget is exhausted" },
  UNPROCESSABLE_CONTENT: { message: "The action cannot be processed" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

/**
 * Mission Control transport (`payments.risk.control.*`), mounted under the
 * existing `riskContract`. Reads are GET, mutations are POST; every mutation
 * is audited and the action decisions are hash-bound by the service.
 */
export const riskControlContract = {
  getState: oc
    .route({ method: "GET", path: "/payments/risk/control/state" })
    .errors(riskControlContractErrors)
    .input(emptyInputSchema)
    .output(riskControlStateDtoSchema),
  updateState: oc
    .route({ method: "POST", path: "/payments/risk/control/state" })
    .errors(riskControlContractErrors)
    .input(updateControlStateInputSchema)
    .output(riskControlStateDtoSchema),
  listEvents: oc
    .route({ method: "GET", path: "/payments/risk/control/events" })
    .errors(riskControlContractErrors)
    .input(listControlEventsInputSchema)
    .output(riskControlEventPageSchema),
  listRuns: oc
    .route({ method: "GET", path: "/payments/risk/control/runs" })
    .errors(riskControlContractErrors)
    .input(listAgentRunsInputSchema)
    .output(riskAgentRunPageSchema),
  getRun: oc
    .route({ method: "GET", path: "/payments/risk/control/runs/{runId}" })
    .errors(riskControlContractErrors)
    .input(agentRunIdInputSchema)
    .output(riskAgentRunDetailDtoSchema),
  cancelRun: oc
    .route({ method: "POST", path: "/payments/risk/control/runs/{runId}/cancel" })
    .errors(riskControlContractErrors)
    .input(cancelAgentRunInputSchema)
    .output(riskAgentRunDtoSchema),
  requestTier2: oc
    .route({ method: "POST", path: "/payments/risk/control/tier2" })
    .errors(riskControlContractErrors)
    .input(requestTier2InputSchema)
    .output(riskAgentRunDtoSchema),
  startTier3Sweep: oc
    .route({ method: "POST", path: "/payments/risk/control/tier3" })
    .errors(riskControlContractErrors)
    .input(startTier3SweepInputSchema)
    .output(riskAgentRunDtoSchema),
  listApprovals: oc
    .route({ method: "GET", path: "/payments/risk/control/approvals" })
    .errors(riskControlContractErrors)
    .input(listApprovalsInputSchema)
    .output(riskAgentActionPageSchema),
  approveAction: oc
    .route({ method: "POST", path: "/payments/risk/control/approvals/{actionId}/approve" })
    .errors(riskControlContractErrors)
    .input(approveActionInputSchema)
    .output(riskAgentActionDtoSchema),
  denyAction: oc
    .route({ method: "POST", path: "/payments/risk/control/approvals/{actionId}/deny" })
    .errors(riskControlContractErrors)
    .input(denyActionInputSchema)
    .output(riskAgentActionDtoSchema),
  revokeAction: oc
    .route({ method: "POST", path: "/payments/risk/control/approvals/{actionId}/revoke" })
    .errors(riskControlContractErrors)
    .input(revokeActionInputSchema)
    .output(riskAgentActionDtoSchema),
  listNextActions: oc
    .route({ method: "GET", path: "/payments/risk/control/next-actions" })
    .errors(riskControlContractErrors)
    .input(emptyInputSchema)
    .output(riskNextActionListSchema),
};
