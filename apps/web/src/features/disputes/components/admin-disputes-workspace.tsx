"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
          <section className="flex flex-col gap-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold">{t("admin.auditExportTitle")}</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={ws.audit.load}
                disabled={ws.audit.pending}
              >
                {ws.audit.pending ? t("admin.auditExportPending") : t("admin.auditExport")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t("admin.auditExportHint")}</p>
            {ws.audit.error ? <p className="text-xs text-destructive">{ws.audit.error}</p> : null}
            {ws.audit.data ? (
              <pre dir="ltr" className="max-h-64 overflow-auto rounded bg-muted/40 p-3 text-xs">
                {JSON.stringify(ws.audit.data, null, 2)}
              </pre>
            ) : null}
          </section>
          {ws.selected.canResolve ? <AdminResolveForm ws={ws} /> : null}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t("admin.selectHint")}</p>
      )}
    </main>
  );
}
