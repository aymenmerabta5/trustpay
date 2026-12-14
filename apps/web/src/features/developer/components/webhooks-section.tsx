"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { useDeveloperWorkspace } from "../use-developer-workspace";

export function WebhooksSection(
  workspace: ReturnType<typeof useDeveloperWorkspace>,
): React.JSX.Element {
  const t = useTranslations("developer");
  const { pending, webhooks: webhookGroup } = workspace;
  const {
    items: webhooks,
    deliveries,
    selectedEndpointId,
    selectEndpoint,
    url: webhookUrl,
    setUrl: setWebhookUrl,
    description: webhookDescription,
    setDescription: setWebhookDescription,
    events: webhookEvents,
    setEvents: setWebhookEvents,
    submit: submitWebhook,
    remove: removeWebhook,
    retry: retryDelivery,
  } = webhookGroup;

  return (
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
  );
}
