import "server-only";

export {
  createDisputesService,
  type DisputesService,
  type DisputesServiceDependencies,
} from "./service";
export { createDrizzleDisputeDirectory, createDisputeNotifier } from "./adapters";
export { DisputeError, DISPUTE_ERROR_CODES, isDisputeError } from "./errors";
export type { DisputeErrorCode } from "./errors";
export {
  DISPUTE_STATUSES,
  DISPUTE_REASON_CODES,
  DISPUTE_RESOLUTIONS,
  DISPUTE_ELIGIBILITY_DAYS,
  DISPUTE_RESPONSE_DAYS,
  canTransitionDispute,
  canPartyContribute,
  canAdminContribute,
  isTerminalDisputeStatus,
  isDisputeReasonCode,
  isWithinEligibilityWindow,
  computeDisputeDueAt,
  computeResolutionPlan,
  assertValidEvidenceUrl,
} from "./pure";
export type {
  DisputeStatus,
  DisputeReasonCode,
  DisputeResolution,
  ResolutionLeg,
  ResolutionPlan,
  ResolutionPlanInput,
} from "./pure";
export type {
  DisputeActor,
  DisputeRecord,
  DisputeEventRecord,
  DisputePage,
  DisputeEventPage,
  OpenDisputeInput,
  ResolveDisputeInput,
} from "./contracts";
export type {
  DisputeDirectoryPort,
  DisputeLedgerPort,
  DisputeNotifierPort,
  DisputeNotificationInput,
} from "./ports";
