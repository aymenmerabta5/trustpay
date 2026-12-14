"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinor } from "../models";
import type { AdminDisputesWorkspace } from "../use-admin-disputes";

export function AdminQueue({ ws }: { ws: AdminDisputesWorkspace }): React.JSX.Element {
  const t = useTranslations("disputes");
  const queue = ws.queue;
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("admin.queueTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        {queue.error ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-destructive">{queue.error}</p>
            <Button type="button" variant="outline" size="sm" onClick={queue.retry}>
              {t("common.retry")}
            </Button>
          </div>
        ) : queue.loading && queue.items.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        ) : queue.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("admin.empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {queue.items.map((dispute) => {
              const isSelected = dispute.id === queue.selectedId;
              return (
                <li key={dispute.id} className="py-2">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => queue.select(dispute.id)}
                    className="flex w-full flex-wrap items-center gap-2 text-start text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span className="font-medium">
                      {formatMinor(dispute.amountMinor, dispute.currency)}
                    </span>
                    <Badge variant="outline">{t(`status.${dispute.status}`)}</Badge>
                    <span className="text-muted-foreground">
                      {t(`reasons.${dispute.reasonCode}`)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
