"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { AdminDisputesWorkspace } from "../use-admin-disputes";
import { AdminQueue } from "./admin-queue";
import { AdminResolveForm } from "./admin-resolve-form";
import { DisputeSummaryCard } from "./dispute-summary-card";
import { DisputeTimeline } from "./dispute-timeline";

export function AdminDisputesWorkspace({ ws }: { ws: AdminDisputesWorkspace }): React.JSX.Element {
  const t = useTranslations("disputes");
  const selected = ws.selected.item;

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("admin.title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("admin.description")}
        </p>
      </header>

      {ws.flow.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{ws.flow.displayedError}</AlertDescription>
        </Alert>
      ) : null}

      <AdminQueue ws={ws} />

      {selected ? (
        <>
          <DisputeSummaryCard
            dispute={selected}
            showOpener
            canEscalate={ws.selected.canEscalate}
            pending={ws.flow.pending}
            onEscalate={ws.flow.escalateSelected}
          />
          <DisputeTimeline items={ws.selected.events} loading={ws.selected.loading} error={null} />
          {ws.selected.canResolve ? <AdminResolveForm ws={ws} /> : null}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t("admin.selectHint")}</p>
      )}
    </main>
  );
}
