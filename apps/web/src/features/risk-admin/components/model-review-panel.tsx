"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { dispositionMessageKey } from "../model";
import type { AnalystQueueViewProps } from "../use-analyst-queue";
import type { AnalystDisposition } from "../types";
import { ReviewActions } from "./review-actions";
import { ReviewCaseSummary } from "./review-case-summary";
import { ReviewDecisionLog } from "./review-decision-log";

const DISPOSITIONS: readonly AnalystDisposition[] = ["confirmed_fraud", "legitimate", "escalated"];

/** One review case: snapshot, lifecycle actions, disposition form and log. */
export function ModelReviewPanel({
  translate,
  locale,
  selected,
  decisions,
  decisionsLoading,
  form,
  busy,
  actionErrorText,
  claim,
  release,
  escalate,
  reopen,
  override,
}: AnalystQueueViewProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{translate("queue.reviewTitle")}</CardTitle>
        <CardDescription>
          {selected ? selected.txnId : translate("queue.selectHint")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {actionErrorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate("queue.actionErrorTitle")}</AlertTitle>
            <AlertDescription>{actionErrorText}</AlertDescription>
          </Alert>
        ) : null}
        {!selected ? (
          <p className="text-sm text-muted-foreground">{translate("queue.selectHint")}</p>
        ) : (
          <>
            <ReviewCaseSummary translate={translate} locale={locale} selected={selected} />
            <ReviewActions
              translate={translate}
              selected={selected}
              busy={busy}
              claim={claim}
              release={release}
              escalate={escalate}
              reopen={reopen}
              override={() =>
                void override(form.getFieldValue("disposition") as AnalystDisposition)
              }
            />

            <form.AppForm>
              <Form form={form} className="gap-4">
                <FieldGroup>
                  <form.AppField name="disposition">
                    {(field) => (
                      <field.SelectField
                        label={translate("queue.dispositionLabel")}
                        options={DISPOSITIONS.map((value) => ({
                          value,
                          label: translate(dispositionMessageKey(value)),
                        }))}
                        disabled={busy}
                      />
                    )}
                  </form.AppField>
                  <form.AppField name="reasonCodes">
                    {(field) => (
                      <field.TextField
                        label={translate("queue.reasonCodesLabel")}
                        placeholder={translate("queue.reasonCodesPlaceholder")}
                        disabled={busy}
                      />
                    )}
                  </form.AppField>
                  <form.AppField name="notes">
                    {(field) => (
                      <field.TextAreaField
                        label={translate("queue.notesLabel")}
                        placeholder={translate("queue.notesPlaceholder")}
                        rows={3}
                        disabled={busy}
                      />
                    )}
                  </form.AppField>
                  <form.AppField name="simulated">
                    {(field) => (
                      <field.CheckboxField
                        label={translate("queue.simulatedLabel")}
                        description={translate("queue.simulatedHint")}
                        disabled={busy}
                      />
                    )}
                  </form.AppField>
                  <Button type="submit" disabled={busy || selected.status !== "in_review"}>
                    {translate("queue.decide")}
                  </Button>
                </FieldGroup>
              </Form>
            </form.AppForm>

            <ReviewDecisionLog
              translate={translate}
              locale={locale}
              decisions={decisions}
              decisionsLoading={decisionsLoading}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}
