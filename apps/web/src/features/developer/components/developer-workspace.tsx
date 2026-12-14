"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { useDeveloperWorkspace } from "../use-developer-workspace";

export function DeveloperWorkspace(
  workspace: ReturnType<typeof useDeveloperWorkspace>,
): React.JSX.Element {
  const t = useTranslations("developer");
  const {
    keys,
    webhooks,
    deliveries,
    selectedEndpointId,
    selectEndpoint,
    keyName,
    setKeyName,
    keyScopes,
    setKeyScopes,
    webhookUrl,
    setWebhookUrl,
    webhookDescription,
    setWebhookDescription,
    webhookEvents,
    setWebhookEvents,
    revealed,
    dismissRevealed,
    pending,
    error,
    submitKey,
    submitWebhook,
    revokeKey,
    rotateKey,
    removeWebhook,
    retryDelivery,
  } = workspace;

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
        <Card>
          <CardHeader>
            <CardTitle>{t("apiKeysTitle")}</CardTitle>
            <CardDescription>{t("apiKeysDescription")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="developer-key-name">{t("keyName")}</Label>
              <Input
                id="developer-key-name"
                value={keyName}
                onChange={(event) => setKeyName(event.target.value)}
                disabled={pending}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="developer-key-scopes">{t("keyScopes")}</Label>
              <Input
                id="developer-key-scopes"
                value={keyScopes}
                onChange={(event) => setKeyScopes(event.target.value)}
                disabled={pending}
              />
            </div>
            <Button type="button" onClick={submitKey} disabled={pending || keyName.trim() === ""}>
              {t("createKey")}
            </Button>
            <ul className="flex flex-col gap-3">
              {keys.map((key) => (
                <li
                  key={key.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                >
                  <span className="text-sm">
                    <span className="font-medium">{key.name}</span>{" "}
                    <span className="font-mono text-muted-foreground">{key.keyPrefix}…</span>{" "}
                    <span className="text-muted-foreground">
                      {key.status} · {key.scopes.join(", ")}
                    </span>
                  </span>
                  <span className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending || key.status !== "active"}
                      onClick={() => rotateKey(key.id)}
                    >
                      {t("rotateKey")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending || key.status !== "active"}
                      onClick={() => revokeKey(key.id)}
                    >
                      {t("revokeKey")}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("webhooksTitle")}</CardTitle>
            <CardDescription>{t("webhooksDescription")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="developer-webhook-url">{t("webhookUrl")}</Label>
              <Input
                id="developer-webhook-url"
                dir="ltr"
                value={webhookUrl}
                onChange={(event) => setWebhookUrl(event.target.value)}
                disabled={pending}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="developer-webhook-events">{t("webhookEvents")}</Label>
              <Input
                id="developer-webhook-events"
                dir="ltr"
                value={webhookEvents}
                onChange={(event) => setWebhookEvents(event.target.value)}
                disabled={pending}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="developer-webhook-description">{t("webhookDescription")}</Label>
              <Input
                id="developer-webhook-description"
                value={webhookDescription}
                onChange={(event) => setWebhookDescription(event.target.value)}
                disabled={pending}
              />
            </div>
            <Button
              type="button"
              onClick={submitWebhook}
              disabled={pending || webhookUrl.trim() === ""}
            >
              {t("createWebhook")}
            </Button>
            <ul className="flex flex-col gap-3">
              {webhooks.map((endpoint) => (
                <li
                  key={endpoint.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                >
                  <button
                    type="button"
                    className="text-start text-sm"
                    aria-current={selectedEndpointId === endpoint.id ? "true" : undefined}
                    onClick={() => selectEndpoint(endpoint.id)}
                  >
                    <span className="font-medium" dir="ltr">
                      {endpoint.url}
                    </span>{" "}
                    <span className="text-muted-foreground">
                      {endpoint.status} · {endpoint.events.join(", ")}
                    </span>
                  </button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => removeWebhook(endpoint.id)}
                  >
                    {t("deleteWebhook")}
                  </Button>
                </li>
              ))}
            </ul>
            {selectedEndpointId ? (
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">{t("deliveriesTitle")}</h3>
                <ul className="flex flex-col gap-2">
                  {deliveries.map((delivery) => (
                    <li
                      key={delivery.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                    >
                      <span>
                        {delivery.eventType} · {delivery.status} · {delivery.attempts}
                        {delivery.responseCode ? ` · HTTP ${delivery.responseCode}` : ""}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => retryDelivery(delivery.id, delivery.endpointId)}
                      >
                        {t("retryDelivery")}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
