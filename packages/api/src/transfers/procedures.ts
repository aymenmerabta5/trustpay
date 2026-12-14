import { implement } from "@orpc/server";
import { createTransfersActions, createRequestsActions } from "./actions";
import { transfersContract, requestsContract } from "./contract";
import type { TransfersTransportContext } from "./context";

export function createTransfersProcedures<TContext extends TransfersTransportContext>() {
  const implementer = implement<typeof transfersContract, TContext>(transfersContract);
  const actions = createTransfersActions();
  return {
    sendTransfer: implementer.sendTransfer.handler(actions.sendTransfer),
    getTransfer: implementer.getTransfer.handler(actions.getTransfer),
    listTransfers: implementer.listTransfers.handler(actions.listTransfers),
    cancelTransfer: implementer.cancelTransfer.handler(actions.cancelTransfer),
    confirmTransfer: implementer.confirmTransfer.handler(actions.confirmTransfer),
  };
}

export type TransfersProcedures<TContext extends TransfersTransportContext> = ReturnType<
  typeof createTransfersProcedures<TContext>
>;

export function createRequestsProcedures<TContext extends TransfersTransportContext>() {
  const implementer = implement<typeof requestsContract, TContext>(requestsContract);
  const actions = createRequestsActions();
  return {
    createPaymentRequest: implementer.createPaymentRequest.handler(actions.createPaymentRequest),
    listPaymentRequests: implementer.listPaymentRequests.handler(actions.listPaymentRequests),
    getPaymentRequest: implementer.getPaymentRequest.handler(actions.getPaymentRequest),
    payPaymentRequest: implementer.payPaymentRequest.handler(actions.payPaymentRequest),
    declinePaymentRequest: implementer.declinePaymentRequest.handler(actions.declinePaymentRequest),
    cancelPaymentRequest: implementer.cancelPaymentRequest.handler(actions.cancelPaymentRequest),
  };
}

export type RequestsProcedures<TContext extends TransfersTransportContext> = ReturnType<
  typeof createRequestsProcedures<TContext>
>;
