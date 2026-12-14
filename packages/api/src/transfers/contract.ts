import { oc } from "@orpc/contract";
import {
  sendTransferInputSchema,
  sendTransferOutputSchema,
  getTransferInputSchema,
  getTransferOutputSchema,
  listTransfersInputSchema,
  listTransfersOutputSchema,
  cancelTransferInputSchema,
  cancelTransferOutputSchema,
  confirmTransferInputSchema,
  confirmTransferOutputSchema,
  createPaymentRequestInputSchema,
  createPaymentRequestOutputSchema,
  listPaymentRequestsInputSchema,
  listPaymentRequestsOutputSchema,
  getPaymentRequestInputSchema,
  getPaymentRequestOutputSchema,
  payPaymentRequestInputSchema,
  payPaymentRequestOutputSchema,
  declinePaymentRequestInputSchema,
  declinePaymentRequestOutputSchema,
  cancelPaymentRequestInputSchema,
  cancelPaymentRequestOutputSchema,
} from "./schemas";

const transfersContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const transfersContract = {
  sendTransfer: oc
    .route({ method: "POST", path: "/payments/transfers" })
    .errors(transfersContractErrors)
    .input(sendTransferInputSchema)
    .output(sendTransferOutputSchema),
  getTransfer: oc
    .route({ method: "GET", path: "/payments/transfers/{transferId}" })
    .errors(transfersContractErrors)
    .input(getTransferInputSchema)
    .output(getTransferOutputSchema),
  listTransfers: oc
    .route({ method: "GET", path: "/payments/transfers" })
    .errors(transfersContractErrors)
    .input(listTransfersInputSchema)
    .output(listTransfersOutputSchema),
  cancelTransfer: oc
    .route({ method: "POST", path: "/payments/transfers/{transferId}/cancel" })
    .errors(transfersContractErrors)
    .input(cancelTransferInputSchema)
    .output(cancelTransferOutputSchema),
  // Additive (A04): recipient confirms receipt of an escrow-held transfer.
  confirmTransfer: oc
    .route({ method: "POST", path: "/payments/transfers/{transferId}/confirm" })
    .errors(transfersContractErrors)
    .input(confirmTransferInputSchema)
    .output(confirmTransferOutputSchema),
};

export const requestsContract = {
  createPaymentRequest: oc
    .route({ method: "POST", path: "/payments/requests" })
    .errors(transfersContractErrors)
    .input(createPaymentRequestInputSchema)
    .output(createPaymentRequestOutputSchema),
  listPaymentRequests: oc
    .route({ method: "GET", path: "/payments/requests" })
    .errors(transfersContractErrors)
    .input(listPaymentRequestsInputSchema)
    .output(listPaymentRequestsOutputSchema),
  getPaymentRequest: oc
    .route({ method: "GET", path: "/payments/requests/{requestId}" })
    .errors(transfersContractErrors)
    .input(getPaymentRequestInputSchema)
    .output(getPaymentRequestOutputSchema),
  payPaymentRequest: oc
    .route({ method: "POST", path: "/payments/requests/{requestId}/pay" })
    .errors(transfersContractErrors)
    .input(payPaymentRequestInputSchema)
    .output(payPaymentRequestOutputSchema),
  declinePaymentRequest: oc
    .route({ method: "POST", path: "/payments/requests/{requestId}/decline" })
    .errors(transfersContractErrors)
    .input(declinePaymentRequestInputSchema)
    .output(declinePaymentRequestOutputSchema),
  cancelPaymentRequest: oc
    .route({ method: "POST", path: "/payments/requests/{requestId}/cancel" })
    .errors(transfersContractErrors)
    .input(cancelPaymentRequestInputSchema)
    .output(cancelPaymentRequestOutputSchema),
};
