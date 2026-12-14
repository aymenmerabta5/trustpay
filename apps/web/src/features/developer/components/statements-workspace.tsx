"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { useStatementsWorkspace } from "../use-statements-workspace";

export function StatementsWorkspace(
  workspace: ReturnType<typeof useStatementsWorkspace>,
): React.JSX.Element {
  const t = useTranslations("developer");
  const {
    statements,
    currency,
    setCurrency,
    from,
    setFrom,
    to,
    setTo,
    pending,
    error,
    downloadName,
    submitExport,
  } = workspace;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h2 className="text-2xl font-semibold tracking-tight">{t("statementsTitle")}</h2>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("statementsDescription")}
        </p>
      </header>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>{t("unavailable")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {downloadName ? (
        <Alert>
          <AlertTitle>{t("exportReady")}</AlertTitle>
          <AlertDescription>{downloadName}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t("exportTitle")}</CardTitle>
          <CardDescription>{t("exportDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="statement-currency">{t("currency")}</Label>
              <Input
                id="statement-currency"
                dir="ltr"
                value={currency}
                onChange={(event) => setCurrency(event.target.value.toUpperCase())}
                disabled={pending}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="statement-from">{t("from")}</Label>
              <Input
                id="statement-from"
                type="date"
                dir="ltr"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                disabled={pending}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="statement-to">{t("to")}</Label>
              <Input
                id="statement-to"
                type="date"
                dir="ltr"
                value={to}
                onChange={(event) => setTo(event.target.value)}
                disabled={pending}
              />
            </div>
          </div>
          <Button type="button" onClick={submitExport} disabled={pending}>
            {t("exportCsv")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("monthlyTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2">
            {statements.map((statement) => (
              <li
                key={statement.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
              >
                <span>
                  {statement.currency} · {statement.entryCount}
                </span>
                <span className="text-muted-foreground">
                  {statement.openingMinor} → {statement.closingMinor}
                </span>
              </li>
            ))}
          </ul>
          {statements.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noStatements")}</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
