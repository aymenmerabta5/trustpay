"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import type { AccountLockViewProps } from "../use-account-lock";

export function LockPanel({
  translate,
  form,
  pending,
  errorText,
  lock,
  unlock,
}: AccountLockViewProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{translate("lock.title")}</CardTitle>
        <CardDescription>{translate("lock.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {errorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{translate("lock.errorTitle")}</AlertTitle>
            <AlertDescription>{errorText}</AlertDescription>
          </Alert>
        ) : null}
        <form.AppForm>
          <Form form={form} className="flex flex-col gap-4">
            <FieldGroup>
              <form.AppField name="userId">
                {(field) => (
                  <field.TextField
                    label={translate("lock.userIdLabel")}
                    disabled={pending}
                    autoComplete="off"
                  />
                )}
              </form.AppField>
              <form.AppField name="reason">
                {(field) => (
                  <field.TextField
                    label={translate("lock.reasonLabel")}
                    disabled={pending}
                    autoComplete="off"
                  />
                )}
              </form.AppField>
            </FieldGroup>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="destructive"
                disabled={pending}
                onClick={() => void lock()}
              >
                {translate("lock.lock")}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => void unlock()}
              >
                {translate("lock.unlock")}
              </Button>
            </div>
          </Form>
        </form.AppForm>
      </CardContent>
    </Card>
  );
}
