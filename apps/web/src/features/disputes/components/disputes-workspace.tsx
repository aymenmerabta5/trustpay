"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { DisputesPageWorkspace } from "../use-disputes";
import { DisputeList } from "./dispute-list";
import { OpenDisputeForm } from "./open-dispute-form";

export function DisputesWorkspace({ ws }: { ws: DisputesPageWorkspace }): React.JSX.Element {
  const t = useTranslations("disputes");
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("list.pageTitle")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("list.description")}
        </p>
      </header>

      <Alert>
        <AlertTitle>{t("protection.title")}</AlertTitle>
        <AlertDescription>{t("protection.body")}</AlertDescription>
      </Alert>

      {ws.flow.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{ws.flow.displayedError}</AlertDescription>
        </Alert>
      ) : null}

      {ws.flow.createdId ? (
        <Alert>
          <AlertTitle>{t("open.createdTitle")}</AlertTitle>
          <AlertDescription>
            <Link
              href={`/disputes/${ws.flow.createdId}`}
              className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {t("open.viewDispute")}
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}

      <OpenDisputeForm ws={ws} />

      <DisputeList
        items={ws.list.items}
        loading={ws.list.loading}
        error={ws.list.error}
        onRetry={ws.list.retry}
      />
    </main>
  );
}
