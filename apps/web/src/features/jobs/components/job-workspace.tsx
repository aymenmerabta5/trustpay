"use client";
import type * as React from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldLabel } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { useJobWorkspace } from "../use-job-workspace";
import { useSurfaceTranslations } from "@/lib/translations";

export function JobWorkspace({
  message,
  setMessage,
  runId,
  setRunId,
  result,
  error,
  isPending,
  enqueue,
  refresh,
  cancel,
}: ReturnType<typeof useJobWorkspace>): React.JSX.Element {
  const t = useSurfaceTranslations("jobs");
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">{t("description")}</p>
      </header>
      {isPending ? <p role="status">{t("pending")}</p> : null}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle as="h2">{t("runTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="job-echo-payload">{t("echoPayload")}</FieldLabel>
              <Input
                disabled={isPending}
                id="job-echo-payload"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </Field>
            <Button disabled={isPending} aria-busy={isPending} className="w-fit" onClick={enqueue}>
              {t("enqueue")}
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle as="h2">{t("statusTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="job-run-id">{t("runId")}</FieldLabel>
              <Input
                disabled={isPending}
                id="job-run-id"
                value={runId}
                onChange={(event) => setRunId(event.target.value)}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={isPending}
                aria-busy={isPending}
                variant="outline"
                onClick={refresh}
              >
                {t("refresh")}
              </Button>
              <Button
                disabled={isPending}
                aria-busy={isPending}
                variant="destructive"
                onClick={cancel}
              >
                {t("cancel")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {result !== null ? (
        <Card>
          <CardHeader>
            <CardTitle as="h2">{t("result")}</CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="max-h-96 overflow-auto rounded-lg bg-muted/50 p-4 text-xs leading-6">
              {JSON.stringify(result, null, 2)}
            </pre>
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
