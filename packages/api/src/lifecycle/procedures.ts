import { implement } from "@orpc/server";
import { createRefundsActions, createRecurringActions } from "./actions";
import { refundsContract, recurringContract } from "./contract";
import type { LifecycleTransportContext } from "./context";

export function createRefundsProcedures<TContext extends LifecycleTransportContext>() {
  const implementer = implement<typeof refundsContract, TContext>(refundsContract);
  const actions = createRefundsActions();
  return {
    requestRefund: implementer.requestRefund.handler(actions.requestRefund),
    listRefunds: implementer.listRefunds.handler(actions.listRefunds),
    getRefund: implementer.getRefund.handler(actions.getRefund),
    approveRefund: implementer.approveRefund.handler(actions.approveRefund),
    rejectRefund: implementer.rejectRefund.handler(actions.rejectRefund),
  };
}

export type RefundsProcedures<TContext extends LifecycleTransportContext> = ReturnType<
  typeof createRefundsProcedures<TContext>
>;

export function createRecurringProcedures<TContext extends LifecycleTransportContext>() {
  const implementer = implement<typeof recurringContract, TContext>(recurringContract);
  const actions = createRecurringActions();
  return {
    createRecurring: implementer.createRecurring.handler(actions.createRecurring),
    listRecurring: implementer.listRecurring.handler(actions.listRecurring),
    getRecurring: implementer.getRecurring.handler(actions.getRecurring),
    pauseRecurring: implementer.pauseRecurring.handler(actions.pauseRecurring),
    resumeRecurring: implementer.resumeRecurring.handler(actions.resumeRecurring),
    cancelRecurring: implementer.cancelRecurring.handler(actions.cancelRecurring),
  };
}

export type RecurringProcedures<TContext extends LifecycleTransportContext> = ReturnType<
  typeof createRecurringProcedures<TContext>
>;
