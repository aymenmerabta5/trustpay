"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { DisputeDetailWorkspace } from "../use-dispute-detail";
import { DisputeContributionForms } from "./dispute-contribution-forms";
import { DisputeSummaryCard } from "./dispute-summary-card";
import { DisputeTimeline } from "./dispute-timeline";

export function DisputeDetailWorkspace({ ws }: { ws: DisputeDetailWorkspace }): React.JSX.Element {
  const t = useTranslations("disputes");
  const dispute = ws.dispute.item;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <p className="text-sm">
          <Link
            href="/disputes"
            className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {t("detail.back")}
          </Link>
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{t("detail.title")}</h1>
      </header>

      {ws.flow.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{ws.flow.displayedError}</AlertDescription>
        </Alert>
      ) : null}
      {ws.flow.notice ? (
        <Alert>
          <AlertTitle>{t("detail.updated")}</AlertTitle>
          <AlertDescription>{ws.flow.notice}</AlertDescription>
        </Alert>
      ) : null}

      {ws.dispute.error ? (
        <Alert variant="destructive">
          <AlertTitle>{t("detail.unavailableTitle")}</AlertTitle>
          <AlertDescription>
            <span className="flex flex-col items-start gap-2">
              {ws.dispute.error}
              <Button type="button" variant="outline" size="sm" onClick={ws.dispute.retry}>
                {t("common.retry")}
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}

      {dispute ? (
        <DisputeSummaryCard
          dispute={dispute}
          showOpener={false}
          canEscalate={ws.flow.canEscalate}
          pending={ws.flow.pending}
          onEscalate={ws.flow.escalate}
        />
      ) : ws.dispute.loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("common.loading")}
        </p>
      ) : null}

      <DisputeTimeline
        items={ws.timeline.items}
        loading={ws.timeline.loading}
        error={ws.timeline.error}
      />

      {ws.flow.canContribute ? (
        <DisputeContributionForms ws={ws} />
      ) : dispute ? (
        <p className="text-sm text-muted-foreground">{t("detail.closedNote")}</p>
      ) : null}
    </main>
  );
}
