"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { blacklistKindMessageKey } from "../model";
import type { BlacklistViewProps } from "../use-blacklist";
import type { BlacklistKind } from "../types";

const KINDS: readonly BlacklistKind[] = ["user", "email", "device", "ip"];

export function BlacklistPanel({
  translate,
  items,
  isLoading,
  loadErrorText,
  form,
  pending,
  removingKey,
  errorText,
  removeEntry,
}: BlacklistViewProps): React.JSX.Element {
  const kindOptions = KINDS.map((kind) => ({
    label: translate(blacklistKindMessageKey(kind)),
    value: kind,
  }));
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{translate("blacklist.title")}</CardTitle>
        <CardDescription>{translate("blacklist.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {loadErrorText || errorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate("blacklist.errorTitle")}</AlertTitle>
            <AlertDescription>{errorText ?? loadErrorText}</AlertDescription>
          </Alert>
        ) : null}
        {isLoading ? (
          <p role="status" className="text-sm text-muted-foreground">
            {translate("common.loading")}
          </p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{translate("blacklist.empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {items.map((entry) => {
              const key = `${entry.kind}:${entry.value}`;
              return (
                <li key={key} className="flex flex-wrap items-center gap-3 px-2 py-2.5">
                  <Badge variant="outline">{translate(blacklistKindMessageKey(entry.kind))}</Badge>
                  <code dir="ltr" className="break-all text-sm">
                    {entry.value}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ms-auto"
                    disabled={removingKey === key || pending}
                    onClick={() => removeEntry(entry)}
                  >
                    {translate("blacklist.remove")}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <form.AppForm>
          <Form form={form} className="flex flex-col gap-4">
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
                <form.AppField name="kind">
                  {(field) => (
                    <field.SelectField
                      label={translate("blacklist.kindLabel")}
                      options={kindOptions}
                      disabled={pending}
                    />
                  )}
                </form.AppField>
                <form.AppField name="value">
                  {(field) => (
                    <field.TextField
                      label={translate("blacklist.valueLabel")}
                      placeholder={translate("blacklist.valuePlaceholder")}
                      disabled={pending}
                    />
                  )}
                </form.AppField>
              </div>
            </FieldGroup>
            <div>
              <Button type="submit" disabled={pending}>
                {translate("blacklist.add")}
              </Button>
            </div>
          </Form>
        </form.AppForm>
      </CardContent>
    </Card>
  );
}
