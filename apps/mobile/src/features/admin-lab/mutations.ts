import { useMutation } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

export function useRunLabScenarioMutation() {
  return useMutation(orpc.lab.runScenario.mutationOptions({}));
}

export function useUpdateLabDefenseMutation() {
  return useMutation(orpc.lab.updateDefenses.mutationOptions({}));
}

export function useResetLabMutation() {
  return useMutation(orpc.lab.resetLab.mutationOptions({}));
}
