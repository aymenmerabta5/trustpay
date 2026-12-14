"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import type { RequestMoneyWorkspace } from "../use-request-money";
import { RequestForm } from "./request-form";
import { RequestLists } from "./request-lists";
import { RiskChallengeModal } from "./risk-challenge-modal";

export function RequestWorkspace({ ws }: { ws: RequestMoneyWorkspace }): React.JSX.Element {
  const t = useTranslations("transfers");
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("request.title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("request.description")}
        </p>
      </header>

      {ws.flow.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{ws.flow.displayedError}</AlertDescription>
        </Alert>
      ) : null}
      {ws.lists.error ? (
        <Alert variant="destructive">
          <AlertDescription>{ws.lists.error}</AlertDescription>
        </Alert>
      ) : null}

      <RequestForm ws={ws} />

      {ws.lists.loading && ws.lists.outgoing.length === 0 && ws.lists.incoming.length === 0 ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <RequestLists ws={ws} />
      )}

      <RiskChallengeModal
        open={ws.flow.challengeOpen}
        pending={ws.flow.pending}
        onRequestStepUp={ws.actions.completeChallenge}
        onCancel={ws.actions.cancelChallenge}
      />
    </main>
  );
}
