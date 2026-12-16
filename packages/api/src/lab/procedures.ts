import { implement } from "@orpc/server";
import { createLabActions } from "./actions";
import { labContract } from "./contract";
import type { LabTransportContext } from "./context";

export function createLabProcedures<TContext extends LabTransportContext>() {
  const implementer = implement<typeof labContract, TContext>(labContract);
  const actions = createLabActions();
  return {
    listScenarios: implementer.listScenarios.handler(actions.listScenarios),
    resetLab: implementer.resetLab.handler(actions.resetLab),
    runScenario: implementer.runScenario.handler(actions.runScenario),
    runQrAdversarial: implementer.runQrAdversarial.handler(actions.runQrAdversarial),
    listRuns: implementer.listRuns.handler(actions.listRuns),
    getRun: implementer.getRun.handler(actions.getRun),
    listRunEvents: implementer.listRunEvents.handler(actions.listRunEvents),
    getDefenses: implementer.getDefenses.handler(actions.getDefenses),
    updateDefenses: implementer.updateDefenses.handler(actions.updateDefenses),
    runTierShowcase: implementer.runTierShowcase.handler(actions.runTierShowcase),
    getLatestTierShowcase: implementer.getLatestTierShowcase.handler(actions.getLatestTierShowcase),
  };
}

export type LabProcedures<TContext extends LabTransportContext> = ReturnType<
  typeof createLabProcedures<TContext>
>;
