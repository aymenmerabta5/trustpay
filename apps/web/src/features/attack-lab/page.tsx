"use client";
import type * as React from "react";
import { AttackLabWorkspace } from "./components/attack-lab-workspace";
import { useAttackLab } from "./use-attack-lab";

export function AttackLabPage(): React.JSX.Element {
  return <AttackLabWorkspace {...useAttackLab()} />;
}
