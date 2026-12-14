import { implement } from "@orpc/server";
import { createPaymentsAdminActions } from "./actions";
import { paymentsAdminContract } from "./contract";
import type { AdminTransportContext } from "./context";

export function createPaymentsAdminProcedures<TContext extends AdminTransportContext>() {
  const implementer = implement<typeof paymentsAdminContract, TContext>(paymentsAdminContract);
  const actions = createPaymentsAdminActions<TContext>();
  return {
    getMetrics: implementer.getMetrics.handler(actions.getMetrics),
    getOverview: implementer.getOverview.handler(actions.getOverview),
    listAuditLogs: implementer.listAuditLogs.handler(actions.listAuditLogs),
    freezeWallet: implementer.freezeWallet.handler(actions.freezeWallet),
    unfreezeWallet: implementer.unfreezeWallet.handler(actions.unfreezeWallet),
    listUsersRisk: implementer.listUsersRisk.handler(actions.listUsersRisk),
  };
}

export type PaymentsAdminProcedures<TContext extends AdminTransportContext> = ReturnType<
  typeof createPaymentsAdminProcedures<TContext>
>;
