"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { SendTransferWorkspace } from "../use-send-transfer";
import { RiskChallengeModal } from "./risk-challenge-modal";
import { SendForm } from "./send-form";
import { TransferHistoryList } from "./transfer-history-list";
import { TransferReceipt } from "./transfer-receipt";

export function SendWorkspace({ ws }: { ws: SendTransferWorkspace }): React.JSX.Element {
  const t = useTranslations("transfers");
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("send.title")}</h1>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">
          {t("send.description")}
        </p>
      </header>

      {ws.flow.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{ws.flow.displayedError}</AlertDescription>
        </Alert>
      ) : null}

      {ws.flow.step === "done" && ws.flow.result ? (
        <TransferReceipt transfer={ws.flow.result} onSendAnother={ws.flow.sendAnother} />
      ) : (
        <SendForm ws={ws} />
      )}

      <TransferHistoryList ws={ws} />

      <RiskChallengeModal
        open={ws.flow.challengeOpen}
        pending={ws.flow.pending}
        onRequestStepUp={ws.flow.completeChallenge}
        onCancel={ws.flow.cancelChallenge}
      />
    </main>
  );
}
