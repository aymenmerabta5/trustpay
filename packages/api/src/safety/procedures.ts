import { implement } from "@orpc/server";
import { createSafetyActions } from "./actions";
import { safetyContract } from "./contract";
import type { SafetyTransportContext } from "./context";

export function createSafetyProcedures<TContext extends SafetyTransportContext>() {
  const implementer = implement<typeof safetyContract, TContext>(safetyContract);
  const actions = createSafetyActions<TContext>();
  return {
    getOverview: implementer.getOverview.handler(actions.getOverview),
    getDailyLimit: implementer.getDailyLimit.handler(actions.getDailyLimit),
    checkPayment: implementer.checkPayment.handler(actions.checkPayment),
    listTrustedMerchants: implementer.listTrustedMerchants.handler(actions.listTrustedMerchants),
    setMerchantTrusted: implementer.setMerchantTrusted.handler(actions.setMerchantTrusted),
    freezeAccount: implementer.freezeAccount.handler(actions.freezeAccount),
    reportFraud: implementer.reportFraud.handler(actions.reportFraud),
    listMyFraudReports: implementer.listMyFraudReports.handler(actions.listMyFraudReports),
    verifyReceipt: implementer.verifyReceipt.handler(actions.verifyReceipt),
    analyst: {
      listCases: implementer.analyst.listCases.handler(actions.analyst.listCases),
      getCase: implementer.analyst.getCase.handler(actions.analyst.getCase),
    },
    privacy: {
      listHolds: implementer.privacy.listHolds.handler(actions.privacy.listHolds),
      runRetentionSweep: implementer.privacy.runRetentionSweep.handler(
        actions.privacy.runRetentionSweep,
      ),
      createLegalHold: implementer.privacy.createLegalHold.handler(actions.privacy.createLegalHold),
      releaseLegalHold: implementer.privacy.releaseLegalHold.handler(
        actions.privacy.releaseLegalHold,
      ),
    },
  };
}

export type SafetyProcedures<TContext extends SafetyTransportContext> = ReturnType<
  typeof createSafetyProcedures<TContext>
>;
