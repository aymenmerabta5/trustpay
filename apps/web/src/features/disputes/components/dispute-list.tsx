"use client";

import type * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinor, type DisputeItem } from "../models";

export function DisputeList({
  items,
  loading,
  error,
  onRetry,
}: {
  items: DisputeItem[];
  loading: boolean;
  error: string | null;
  onRetry(): void;
}): React.JSX.Element {
  const t = useTranslations("disputes");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("list.title")}</CardTitle>
      </CardHeader>
      <CardContent>
        {error ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-destructive">{error}</p>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              {t("common.retry")}
            </Button>
          </div>
        ) : loading && items.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("list.empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {items.map((dispute) => (
              <li key={dispute.id} className="py-3">
                <Link
                  href={`/disputes/${dispute.id}`}
                  className="flex flex-wrap items-center gap-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="font-medium">
                    {formatMinor(dispute.amountMinor, dispute.currency)}
                  </span>
                  <Badge variant="outline">{t(`status.${dispute.status}`)}</Badge>
                  <span className="text-muted-foreground">
                    {t(`reasons.${dispute.reasonCode}`)}
                  </span>
                  <span className="ms-auto text-xs text-muted-foreground">
                    {new Date(dispute.createdAt).toLocaleDateString()}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
