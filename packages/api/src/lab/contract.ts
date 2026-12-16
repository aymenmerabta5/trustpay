import { oc } from "@orpc/contract";
import {
  listScenariosInputSchema,
  listScenariosOutputSchema,
  resetLabInputSchema,
  resetLabOutputSchema,
  runScenarioInputSchema,
  runScenarioOutputSchema,
  runQrAdversarialInputSchema,
  runQrAdversarialOutputSchema,
  listRunsInputSchema,
  listRunsOutputSchema,
  getRunInputSchema,
  getRunOutputSchema,
  listRunEventsInputSchema,
  listRunEventsOutputSchema,
  getDefensesInputSchema,
  getDefensesOutputSchema,
  updateDefensesInputSchema,
  updateDefensesOutputSchema,
  runTierShowcaseInputSchema,
  runTierShowcaseOutputSchema,
  getLatestTierShowcaseInputSchema,
  getLatestTierShowcaseOutputSchema,
} from "./schemas";

const labContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const labContract = {
  listScenarios: oc
    .route({ method: "GET", path: "/lab/scenarios" })
    .errors(labContractErrors)
    .input(listScenariosInputSchema)
    .output(listScenariosOutputSchema),
  resetLab: oc
    .route({ method: "POST", path: "/lab/reset" })
    .errors(labContractErrors)
    .input(resetLabInputSchema)
    .output(resetLabOutputSchema),
  runScenario: oc
    .route({ method: "POST", path: "/lab/runs" })
    .errors(labContractErrors)
    .input(runScenarioInputSchema)
    .output(runScenarioOutputSchema),
  runQrAdversarial: oc
    .route({ method: "POST", path: "/lab/qr-adversarial" })
    .errors(labContractErrors)
    .input(runQrAdversarialInputSchema)
    .output(runQrAdversarialOutputSchema),
  listRuns: oc
    .route({ method: "GET", path: "/lab/runs" })
    .errors(labContractErrors)
    .input(listRunsInputSchema)
    .output(listRunsOutputSchema),
  getRun: oc
    .route({ method: "GET", path: "/lab/runs/{runId}" })
    .errors(labContractErrors)
    .input(getRunInputSchema)
    .output(getRunOutputSchema),
  listRunEvents: oc
    .route({ method: "GET", path: "/lab/runs/{runId}/events" })
    .errors(labContractErrors)
    .input(listRunEventsInputSchema)
    .output(listRunEventsOutputSchema),
  getDefenses: oc
    .route({ method: "GET", path: "/lab/defenses" })
    .errors(labContractErrors)
    .input(getDefensesInputSchema)
    .output(getDefensesOutputSchema),
  updateDefenses: oc
    .route({ method: "POST", path: "/lab/defenses" })
    .errors(labContractErrors)
    .input(updateDefensesInputSchema)
    .output(updateDefensesOutputSchema),
  runTierShowcase: oc
    .route({ method: "POST", path: "/lab/tier-showcase" })
    .errors(labContractErrors)
    .input(runTierShowcaseInputSchema)
    .output(runTierShowcaseOutputSchema),
  getLatestTierShowcase: oc
    .route({ method: "GET", path: "/lab/tier-showcase" })
    .errors(labContractErrors)
    .input(getLatestTierShowcaseInputSchema)
    .output(getLatestTierShowcaseOutputSchema),
};
