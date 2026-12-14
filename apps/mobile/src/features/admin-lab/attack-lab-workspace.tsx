import type * as React from "react";
import { useAttackLab } from "./use-attack-lab";
import { AttackLabSection } from "./components/attack-lab-section";

export function AttackLabWorkspace(): React.JSX.Element {
  const model = useAttackLab();
  return <AttackLabSection model={model} />;
}
