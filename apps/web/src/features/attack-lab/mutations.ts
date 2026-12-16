import { orpcClient } from "@/lib/orpc";
import type { LabRun, LabScenarioCode } from "./model";
import type { TierShowcase } from "./tier-model";

export function resetLabSandbox(): Promise<{ reset: boolean; walletsReset: number }> {
  return orpcClient.lab.resetLab({});
}

export function runLabScenario(input: {
  scenario: LabScenarioCode;
  defenseEnabled?: boolean;
}): Promise<LabRun> {
  return orpcClient.lab.runScenario({
    scenario: input.scenario,
    ...(input.defenseEnabled !== undefined ? { defenseEnabled: input.defenseEnabled } : {}),
  });
}

export function runQrAdversarialLibrary(input: { defenseEnabled?: boolean } = {}): Promise<LabRun> {
  return orpcClient.lab.runQrAdversarial(
    input.defenseEnabled !== undefined ? { defenseEnabled: input.defenseEnabled } : {},
  );
}

export function runTierShowcase(): Promise<TierShowcase> {
  return orpcClient.lab.runTierShowcase({});
}

export function updateLabDefense(input: {
  scenario: LabScenarioCode;
  defenseEnabled: boolean;
}): Promise<{
  scenario: string;
  defenseEnabled: boolean;
  challengeThreshold: number | null;
  holdThreshold: number | null;
}> {
  return orpcClient.lab.updateDefenses({
    scenario: input.scenario,
    defenseEnabled: input.defenseEnabled,
  });
}
