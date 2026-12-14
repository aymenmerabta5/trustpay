"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { decisionMessageKey, eventAmount, formatEventTime, formatRiskAmount } from "../model";
import type { FraudQueueViewProps } from "../use-fraud-queue";

export function ReviewPanel({
  translate,
  locale,
  selected,
  form,
  pending,
  pendingEventId,
  reviewErrorText,
  approve,
  reject,
  dismiss,
}: FraudQueueViewProps): React.JSX.Element {
  const amount = selected ? eventAmount(selected) : null;
  const busy = pending && pendingEventId === selected?.id;
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{translate("fraud.review")}</CardTitle>
        <CardDescription>
          {selected ? (selected.reason ?? selected.subjectType) : translate("fraud.selectHint")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {reviewErrorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate("fraud.reviewErrorTitle")}</AlertTitle>
            <AlertDescription>{reviewErrorText}</AlertDescription>
          </Alert>
        ) : null}
        {selected ? (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">{translate("fraud.decision")}</dt>
              <dd>
                <Badge variant="secondary">
                  {translate(decisionMessageKey(selected.decision))}
                </Badge>
              </dd>
              <dt className="text-muted-foreground">{translate("fraud.score")}</dt>
              <dd className="tabular-nums">{selected.score}</dd>
              <dt className="text-muted-foreground">{translate("fraud.user")}</dt>
              <dd>
                <code dir="ltr" className="break-all text-xs">
                  {selected.userId ?? "—"}
                </code>
              </dd>
              {amount ? (
                <>
                  <dt className="text-muted-foreground">{translate("fraud.amount")}</dt>
                  <dd className="tabular-nums">{formatRiskAmount(amount, locale)}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">{translate("fraud.createdAt")}</dt>
              <dd>{formatEventTime(selected.createdAt, locale)}</dd>
              {selected.ruleHits.length > 0 ? (
                <>
                  <dt className="text-muted-foreground">{translate("fraud.reason")}</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {selected.ruleHits.map((hit, index) => (
                      <Badge key={`${hit.ruleCode}-${index}`} variant="outline">
                        {hit.ruleCode} +{hit.scoreContribution}
                      </Badge>
                    ))}
                  </dd>
                </>
              ) : null}
            </dl>
            <form.AppForm>
              <Form form={form} className="flex flex-col gap-4">
                <FieldGroup>
                  <form.AppField name="note">
                    {(field) => (
                      <field.TextAreaField
                        label={translate("fraud.noteLabel")}
                        description={translate("fraud.noteDescription")}
                        placeholder={translate("fraud.notePlaceholder")}
                        disabled={busy}
                        rows={3}
                      />
                    )}
                  </form.AppField>
                </FieldGroup>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" disabled={busy} onClick={() => void approve()}>
                    {translate("fraud.approve")}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => void reject()}
                  >
                    {translate("fraud.reject")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void dismiss()}
                  >
                    {translate("fraud.dismiss")}
                  </Button>
                </div>
              </Form>
            </form.AppForm>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{translate("fraud.selectHint")}</p>
        )}
      </CardContent>
    </Card>
  );
}
