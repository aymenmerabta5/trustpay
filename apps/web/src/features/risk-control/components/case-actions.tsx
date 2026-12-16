"use client";

import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CaseCapabilities } from "../model";
import type { RiskControlTranslate } from "../translations";
import type { AnalystQueueItem } from "../types";
import type { CaseCommandsViewProps } from "../use-cases";
import { CaseDispositionForm } from "./case-disposition-form";

/**
 * Lifecycle commands for the selected case: claim/release/escalate/reopen,
 * the manual Tier 2 request and the disposition form. Buttons are only
 * offered when the role's queue permission could allow them; the server
 * re-checks every call.
 */
export function CaseActions({
  selected,
  commands,
  capabilities,
  translate,
  onOpenRun,
}: {
  selected: AnalystQueueItem;
  commands: CaseCommandsViewProps;
  capabilities: CaseCapabilities;
  translate: RiskControlTranslate;
  onOpenRun: (runId: string) => void;
}): React.JSX.Element {
  const t = translate;
  const pending = commands.pending;
  const requestedRun = commands.requestedRun;

  return (
    <Card>
      <CardHeader className="gap-1">
        <CardTitle as="h2">{t("cases.actionsTitle")}</CardTitle>
        <CardDescription>{t("cases.dispositionTitle")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {commands.actionErrorText ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("cases.actionErrorTitle")}</AlertTitle>
            <AlertDescription>{commands.actionErrorText}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending || !capabilities.canDecide || selected.status !== "pending"}
            onClick={() => void commands.claim()}
          >
            {t("cases.claim")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending || !capabilities.canDecide || selected.status !== "in_review"}
            onClick={() => void commands.release()}
          >
            {t("cases.release")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={
              pending ||
              !capabilities.canDecide ||
              (selected.status !== "pending" && selected.status !== "in_review")
            }
            onClick={() => void commands.escalate()}
          >
            {t("cases.escalate")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={
              pending ||
              !capabilities.canDecide ||
              (selected.status !== "decided" &&
                selected.status !== "escalated" &&
                selected.status !== "expired")
            }
            onClick={() => void commands.reopen()}
          >
            {t("cases.reopen")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending || !capabilities.canRequestTier2}
            onClick={() => void commands.investigate()}
          >
            {t("cases.investigate")}
          </Button>
        </div>

        {requestedRun ? (
          <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-success">
            {t("cases.requestedRun")}: <span className="font-mono text-xs">{requestedRun.id}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onOpenRun(requestedRun.id)}
            >
              {t("cases.openRun")}
            </Button>
          </p>
        ) : null}

        <CaseDispositionForm
          selected={selected}
          commands={commands}
          capabilities={capabilities}
          translate={t}
        />
      </CardContent>
    </Card>
  );
}
