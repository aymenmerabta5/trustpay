import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { LoadingBlock } from "@/features/admin-users/components/admin-ui";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import type { AnalystActionAvailability } from "../analyst-model";
import type { AnalystDisposition, AnalystQueueItem } from "../types";
import { AnalystCaseActions } from "./analyst-case-actions";
import { AnalystCaseEvidence } from "./analyst-case-evidence";
import { AnalystCaseSignals } from "./analyst-case-signals";

export function AnalystCasePanel({
  t,
  locale,
  selected,
  isLoading,
  pending,
  errorText,
  availability,
  notes,
  onNotesChange,
  reasonCodes,
  onReasonCodesChange,
  disposition,
  onDispositionChange,
  onClaim,
  onRelease,
  onRecordDisposition,
  onEscalate,
  onReopen,
}: {
  t: AdminNativeTranslate;
  locale: string;
  selected: AnalystQueueItem | null;
  isLoading: boolean;
  pending: boolean;
  errorText: string | null;
  availability: AnalystActionAvailability;
  notes: string;
  onNotesChange: (value: string) => void;
  reasonCodes: string;
  onReasonCodesChange: (value: string) => void;
  disposition: AnalystDisposition;
  onDispositionChange: (value: AnalystDisposition) => void;
  onClaim: () => void;
  onRelease: () => void;
  onRecordDisposition: () => void;
  onEscalate: () => void;
  onReopen: () => void;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("analystQueue.caseTitle")}</CardTitle>
        <CardDescription>
          {selected ? selected.txnId : t("analystQueue.selectHint")}
        </CardDescription>
      </CardHeader>
      <CardContent className="gap-4">
        {errorText ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("analystQueue.actionErrorTitle")}</AlertTitle>
            <AlertDescription>{errorText}</AlertDescription>
          </Alert>
        ) : null}
        {isLoading && !selected ? <LoadingBlock label={t("common.loading")} /> : null}
        {!selected && !isLoading ? (
          <Text className="text-sm text-muted-foreground">{t("analystQueue.selectHint")}</Text>
        ) : null}
        {selected ? (
          <>
            <AnalystCaseEvidence t={t} locale={locale} selected={selected} />
            <AnalystCaseSignals t={t} selected={selected} />
            <AnalystCaseActions
              t={t}
              pending={pending}
              availability={availability}
              notes={notes}
              onNotesChange={onNotesChange}
              reasonCodes={reasonCodes}
              onReasonCodesChange={onReasonCodesChange}
              disposition={disposition}
              onDispositionChange={onDispositionChange}
              onClaim={onClaim}
              onRelease={onRelease}
              onRecordDisposition={onRecordDisposition}
              onEscalate={onEscalate}
              onReopen={onReopen}
            />
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
