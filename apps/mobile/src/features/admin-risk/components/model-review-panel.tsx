import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { QueueReviewModel } from "../use-queue-review";
import { ReviewActions } from "./review-actions";
import { ReviewCaseSummary } from "./review-case-summary";
import { ReviewDecisionLog } from "./review-decision-log";
import { ReviewDispositionForm } from "./review-disposition-form";

/** One review case: snapshot, lifecycle actions, disposition form and log. */
export function ModelReviewPanel({ model }: { model: QueueReviewModel }): React.JSX.Element {
  const { t, locale, form, selected, busy } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("queue.reviewTitle")}</CardTitle>
        <CardDescription>{selected ? selected.txnId : t("queue.selectHint")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-4">
        {model.actionErrorText ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("queue.actionErrorTitle")}</AlertTitle>
            <AlertDescription>{model.actionErrorText}</AlertDescription>
          </Alert>
        ) : null}
        {!selected ? (
          <Text className="text-sm text-muted-foreground">{t("queue.selectHint")}</Text>
        ) : (
          <>
            <ReviewCaseSummary t={t} locale={locale} selected={selected} />
            <ReviewActions
              t={t}
              selected={selected}
              busy={busy}
              claim={() => void model.claim()}
              release={() => void model.release()}
              escalate={() => void model.escalate()}
              reopen={() => void model.reopen()}
              override={() => void model.override(form.state.values.disposition)}
            />
            <ReviewDispositionForm model={model} />
            <ReviewDecisionLog
              t={t}
              locale={locale}
              decisions={model.decisions}
              decisionsLoading={model.decisionsLoading}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}
