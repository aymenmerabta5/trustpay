"use client";

import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor } from "../models";
import type { RefundReviewsModel } from "../use-refund-reviews";

export function RefundReviewsList({ model }: { model: RefundReviewsModel }): React.JSX.Element {
  const t = useTranslations("lifecycle");
  const locale = useLocale();

  if (model.loading && model.items.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6" aria-busy="true">
          <Skeleton className="h-24 w-full" />
        </CardContent>
      </Card>
    );
  }
  if (model.error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("refunds.title")}</AlertTitle>
        <AlertDescription>{model.error}</AlertDescription>
      </Alert>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("refunds.title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {model.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{model.displayedError}</AlertDescription>
          </Alert>
        ) : null}
        {model.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("refunds.empty")}</p>
        ) : (
          model.items.map((item) => (
            <article key={item.id} className="flex flex-col gap-2 rounded-lg border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium" dir="ltr">
                  {formatMinor(item.amountMinor, item.currency, locale)}
                </span>
                <Badge variant="secondary">{t(`status.${item.status}` as never)}</Badge>
              </div>
              {item.reason ? (
                <p className="text-sm text-muted-foreground" dir="auto">
                  {item.reason}
                </p>
              ) : null}
              {item.status === "requested" ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={model.pending}
                    onClick={() => model.approve(item.id)}
                  >
                    {t("refunds.approve")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={model.pending}
                    onClick={() => model.reject(item.id)}
                  >
                    {t("refunds.reject")}
                  </Button>
                </div>
              ) : null}
            </article>
          ))
        )}
      </CardContent>
    </Card>
  );
}
