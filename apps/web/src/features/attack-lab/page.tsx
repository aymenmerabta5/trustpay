"use client";
import type * as React from "react";
import { AttackLabWorkspace } from "./components/attack-lab-workspace";
import { useAttackLab } from "./use-attack-lab";
import { useTierShowcase } from "./use-tier-showcase";

export function AttackLabPage(): React.JSX.Element {
  const lab = useAttackLab();
  const tierShowcase = useTierShowcase();
  return <AttackLabWorkspace {...lab} tierShowcase={tierShowcase} />;
}
