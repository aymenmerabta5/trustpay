import type * as React from "react";
import { View } from "react-native";
import { SectionHeading } from "@/features/admin-users/components/admin-ui";
import type { AnalystCaseModel } from "../use-analyst-case";
import type { AnalystQueueModel } from "../use-analyst-queue";
import type { AnalystQueueItem } from "../types";
import { AnalystCasePanel } from "./analyst-case-panel";
import { AnalystDecisionLog } from "./analyst-decision-log";
import { AnalystMetrics } from "./analyst-metrics";
import { AnalystQueue } from "./analyst-queue";

export function AnalystSection({
  queue,
  analystCase,
}: {
  queue: AnalystQueueModel;
  analystCase: AnalystCaseModel;
}): React.JSX.Element {
  const { t } = queue;
  const selectItem = (item: AnalystQueueItem): void => {
    analystCase.resetDraft();
    queue.selectItem(item);
  };
  return (
    <View className="gap-4">
      <SectionHeading
        badge={t("common.simulated")}
        title={t("analystQueue.title")}
        description={t("analystQueue.description")}
      />
      <AnalystMetrics
        t={t}
        metrics={queue.metrics}
        isLoading={queue.metricsLoading}
        errorText={queue.metricsErrorText}
        onRetry={queue.retryMetrics}
      />
      <AnalystQueue
        t={t}
        locale={queue.locale}
        items={queue.items}
        selectedId={queue.selectedId}
        status={queue.status}
        isLoading={queue.queueLoading}
        errorText={queue.queueErrorText}
        onStatusChange={queue.changeStatus}
        onSelect={selectItem}
        onRetry={queue.retryQueue}
      />
      <AnalystCasePanel
        t={t}
        locale={queue.locale}
        selected={analystCase.selected}
        isLoading={analystCase.itemLoading}
        pending={analystCase.pending}
        errorText={analystCase.actionErrorText}
        availability={analystCase.availability}
        notes={analystCase.notes}
        onNotesChange={analystCase.setNotes}
        reasonCodes={analystCase.reasonCodes}
        onReasonCodesChange={analystCase.setReasonCodes}
        disposition={analystCase.disposition}
        onDispositionChange={analystCase.setDisposition}
        onClaim={() => void analystCase.claim()}
        onRelease={() => void analystCase.release()}
        onRecordDisposition={() => void analystCase.recordDisposition()}
        onEscalate={() => void analystCase.escalate()}
        onReopen={() => void analystCase.reopen()}
      />
      <AnalystDecisionLog
        t={t}
        locale={queue.locale}
        decisions={analystCase.decisions}
        isLoading={analystCase.decisionsLoading}
        errorText={analystCase.decisionsErrorText}
      />
    </View>
  );
}
