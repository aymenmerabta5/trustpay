"use client";

import type * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { caseCapabilities } from "./model";
import type { RiskControlTranslate } from "./translations";
import { useCaseCommands, useCaseQueue } from "./use-cases";
import { CaseActions } from "./components/case-actions";
import { CaseDecisionLog } from "./components/case-decision-log";
import { CaseList } from "./components/case-list";
import { CaseReport } from "./components/case-report";

/**
 * Cases workspace container: composes the queue read model with the command
 * model and hands the views their typed slices. Analysts and admins share it;
 * the role projection only hides commands the server would refuse.
 */
export function CasesWorkspace({
  role,
  translate,
  locale,
  onOpenRun,
}: {
  role: string | null;
  translate: RiskControlTranslate;
  locale: string;
  onOpenRun: (runId: string) => void;
}): React.JSX.Element {
  const capabilities = caseCapabilities(role);
  const queue = useCaseQueue();
  const commands = useCaseCommands({ selected: queue.selected, capabilities });
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <CaseList
        queue={queue}
        translate={translate}
        locale={locale}
        onSelect={(queueId) => {
          commands.clearError();
          queue.selectItem(queueId);
        }}
      />
      <div className="flex flex-col gap-6">
        {queue.selected ? (
          <>
            <CaseReport selected={queue.selected} translate={translate} locale={locale} />
            <CaseActions
              selected={queue.selected}
              commands={commands}
              capabilities={capabilities}
              translate={translate}
              onOpenRun={onOpenRun}
            />
            <CaseDecisionLog
              commands={commands}
              capabilities={capabilities}
              translate={translate}
              locale={locale}
            />
          </>
        ) : (
          <Card>
            <CardContent className="py-8">
              <p className="text-sm text-muted-foreground">{translate("cases.selectHint")}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
