"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { useDeveloperWorkspace } from "../use-developer-workspace";
import { ApiKeysSection } from "./api-keys-section";
import { WebhooksSection } from "./webhooks-section";

export function DeveloperWorkspace(
  workspace: ReturnType<typeof useDeveloperWorkspace>,
): React.JSX.Element {
  const t = useTranslations("developer");
  const { revealed, dismissRevealed, error } = workspace;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h2 className="text-2xl font-semibold tracking-tight">{t("title")}</h2>
        <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground">{t("description")}</p>
      </header>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>{t("unavailable")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {revealed?.value ? (
        <Alert>
          <AlertTitle>{t("secretTitle")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span className="break-all font-mono text-sm">{revealed.value}</span>
            <span className="text-sm">{t("secretNote")}</span>
            <Button type="button" size="sm" variant="outline" onClick={dismissRevealed}>
              {t("secretDismiss")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <ApiKeysSection {...workspace} />
        <WebhooksSection {...workspace} />
      </div>
    </div>
  );
}
