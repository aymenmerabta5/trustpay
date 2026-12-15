import "server-only";

export { createLabService, type LabService, type LabServiceDependencies } from "./service";
export { createLabRunner, type LabRunner } from "./runner";
export { createLabDisputeAdapter, createLabRefundAdapter } from "./adapters";
export { LabError, LAB_ERROR_CODES, isLabError, type LabErrorCode } from "./errors";
export {
  LAB_DEFENSE_LAYERS,
  LAB_DEFENSE_LAYER_GROUPS,
  defenseLayerForErrorCode,
  defenseLayerForQrCode,
  defenseLayerForRuleCode,
  defenseLayerGroup,
  defenseLayersForQrCodes,
  defenseLayersForRuleCodes,
  isLabDefenseLayerId,
  type LabDefenseLayerGroup,
  type LabDefenseLayerId,
} from "./layers";
export {
  LAB_CURRENCY,
  LAB_PERSONAS,
  LAB_SCENARIOS,
  LAB_SYNTHETIC_SIGNALS,
  LAB_TARGET_BALANCES_MINOR,
  LAB_USER_IDS,
  computeLabVerdict,
  defaultTargetForScenario,
  isLabScenarioCode,
  isLabUserId,
  personaKeyOf,
  scenarioByCode,
  type LabScenarioCode,
  type LabScenarioDef,
  type LabStepDecision,
  type LabStepOutcome,
  type LabUserId,
  type LabVerdict,
  type LabVerdictResult,
} from "./pure";
export type {
  GetDefensesInput,
  LabActor,
  LabDefenseRecord,
  LabRunEventRecord,
  LabRunRecord,
  LabRunStatus,
  LabScenarioRecord,
  ListRunEventsInput,
  ListRunsInput,
  ResetLabInput,
  ResetLabResult,
  RunScenarioInput,
  UpdateDefensesInput,
} from "./contracts";
export type {
  LabDisputesPort,
  LabLedgerPort,
  LabRefundsPort,
  LabRiskPort,
  LabTransfersPort,
  LabWalletPort,
} from "./ports";
