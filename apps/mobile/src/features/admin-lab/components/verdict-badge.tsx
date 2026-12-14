import type * as React from "react";
import { Badge } from "@/components/ui/badge";
import { verdictKey, verdictOf } from "../model";
import type { LabRun } from "../types";
import type { AttackLabModel } from "../use-attack-lab";

type T = AttackLabModel["t"];

export function VerdictBadge({ run, t }: { run: LabRun | null; t: T }): React.JSX.Element | null {
  const verdict = verdictOf(run);
  const key = verdictKey(verdict);
  if (!key) return null;
  return (
    <Badge
      variant={
        verdict === "stopped" ? "default" : verdict === "succeeded" ? "destructive" : "secondary"
      }
    >
      {t(key)}
    </Badge>
  );
}
