"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DisputeEventItem } from "../models";

export function DisputeTimeline({
  items,
  loading,
  error,
}: {
  items: DisputeEventItem[];
  loading: boolean;
  error: string | null;
}): React.JSX.Element {
  const t = useTranslations("disputes");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("detail.timelineTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : loading && items.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("detail.timelineEmpty")}</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {items.map((event) => (
              <li key={event.id} className="flex flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">{t(`detail.actors.${event.actorKind}`)}</Badge>
                  <span>{new Date(event.createdAt).toLocaleString()}</span>
                </span>
                <p className="text-sm" dir="auto">
                  {event.body}
                </p>
                {event.evidenceUrl ? (
                  <a
                    href={event.evidenceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-fit text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    dir="ltr"
                  >
                    {t("detail.evidenceLink")}
                  </a>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
