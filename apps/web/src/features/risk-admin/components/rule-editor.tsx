"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { conditionFieldMessageKey, decisionMessageKey, RISK_DECISIONS, ruleTypeOf } from "../model";
import type { RiskRulesViewProps } from "../use-risk-rules";

export function RuleEditor({
  translate,
  selected,
  fieldKeys,
  form,
  saving,
  errorText,
  errorTitleKey,
  clearSelection,
}: RiskRulesViewProps): React.JSX.Element | null {
  if (!selected) return null;
  const actionOptions = RISK_DECISIONS.map((decision) => ({
    label: translate(decisionMessageKey(decision)),
    value: decision,
  }));
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">
          {translate("rules.editing")}: {selected.name}
        </CardTitle>
        <CardDescription>
          <code dir="ltr">{selected.code}</code> · {translate("rules.typeLabel")}:{" "}
          {ruleTypeOf(selected)} · {translate("rules.scopeLabel")}: {selected.scope}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {errorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate(errorTitleKey)}</AlertTitle>
            <AlertDescription>{errorText}</AlertDescription>
          </Alert>
        ) : null}
        <form.AppForm>
          <Form form={form} className="flex flex-col gap-5">
            <FieldGroup>
              <form.AppField name="action">
                {(field) => (
                  <field.SelectField
                    label={translate("rules.action")}
                    options={actionOptions}
                    disabled={saving}
                  />
                )}
              </form.AppField>
              <div className="grid gap-4 sm:grid-cols-2">
                <form.AppField name="scoreContribution">
                  {(field) => (
                    <field.TextField
                      type="number"
                      label={translate("rules.score")}
                      disabled={saving}
                    />
                  )}
                </form.AppField>
                <form.AppField name="priority">
                  {(field) => (
                    <field.TextField
                      type="number"
                      label={translate("rules.priority")}
                      disabled={saving}
                    />
                  )}
                </form.AppField>
              </div>
              <form.AppField name="enabled">
                {(field) => (
                  <field.CheckboxField label={translate("rules.enabled")} disabled={saving} />
                )}
              </form.AppField>
              {fieldKeys.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {fieldKeys.map((fieldKey) => (
                    <form.AppField key={fieldKey} name={`fields.${fieldKey}`}>
                      {(field) => (
                        <field.TextField
                          type="number"
                          label={translate(conditionFieldMessageKey(fieldKey))}
                          disabled={saving}
                        />
                      )}
                    </form.AppField>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {translate("rules.noNumericFields")}
                </p>
              )}
            </FieldGroup>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saving}>
                {translate("rules.save")}
              </Button>
              <Button type="button" variant="outline" disabled={saving} onClick={clearSelection}>
                {translate("rules.close")}
              </Button>
            </div>
          </Form>
        </form.AppForm>
      </CardContent>
    </Card>
  );
}
