"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinor, type DisputeItem } from "../models";

export function DisputeSummaryCard({
  dispute,
  showOpener,
  canEscalate,
  pending,
  onEscalate,
}: {
  dispute: DisputeItem;
  showOpener: boolean;
  canEscalate: boolean;
  pending: boolean;
  onEscalate(): void;
}): React.JSX.Element {
  const t = useTranslations("disputes");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="flex flex-wrap items-center gap-2">
          {formatMinor(dispute.amountMinor, dispute.currency)}
          <Badge variant="outline">{t(`status.${dispute.status}`)}</Badge>
          {dispute.resolution ? (
            <Badge variant="secondary">{t(`admin.resolutions.${dispute.resolution}`)}</Badge>
          ) : null}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{t("detail.reason")}</dt>
            <dd>{t(`reasons.${dispute.reasonCode}`)}</dd>
          </div>
          {showOpener ? (
            <div>
              <dt className="text-muted-foreground">{t("admin.openedBy")}</dt>
              <dd dir="ltr" className="break-all">
                {dispute.openedByUserId}
              </dd>
            </div>
          ) : null}
          {dispute.dueAt ? (
            <div>
              <dt className="text-muted-foreground">{t("detail.dueAt")}</dt>
              <dd>{new Date(dispute.dueAt).toLocaleDateString()}</dd>
            </div>
          ) : null}
          {dispute.resolutionNote ? (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">{t("detail.resolutionNote")}</dt>
              <dd dir="auto">{dispute.resolutionNote}</dd>
            </div>
          ) : null}
        </dl>
        <p className="text-sm text-muted-foreground">{t("detail.freezeNote")}</p>
        {canEscalate ? (
          <div>
            <Button type="button" variant="outline" disabled={pending} onClick={onEscalate}>
              {t("detail.escalate")}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
