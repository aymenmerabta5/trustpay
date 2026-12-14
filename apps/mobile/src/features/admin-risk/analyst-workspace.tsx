import type * as React from "react";
import { AnalystSection } from "./components/analyst-section";
import { useAnalystCase } from "./use-analyst-case";
import { useAnalystQueue } from "./use-analyst-queue";

export function AnalystWorkspace(): React.JSX.Element {
  const queue = useAnalystQueue();
  const analystCase = useAnalystCase(queue.selectedId);
  return <AnalystSection queue={queue} analystCase={analystCase} />;
}
