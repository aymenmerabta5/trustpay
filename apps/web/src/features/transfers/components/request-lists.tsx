"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { formatMinor, type PaymentRequestItem } from "../models";
import type { RequestMoneyWorkspace } from "../use-request-money";

function RequestRow({
  request,
  primary,
  secondary,
}: {
  request: PaymentRequestItem;
  primary?: React.JSX.Element;
  secondary?: React.JSX.Element;
}): React.JSX.Element {
  const t = useTranslations("transfers");
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-3 py-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {formatMinor(request.amountMinor, request.currency)}
            {request.note ? (
              <span className="text-muted-foreground" dir="auto">
                {" "}
                · {request.note}
              </span>
            ) : null}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("request.linkLabel")}:{" "}
            <code dir="ltr" className="break-all">
              /request/{request.token ?? request.id}
            </code>
          </p>
        </div>
        <Badge variant="secondary">{request.status}</Badge>
        {primary}
        {secondary}
      </CardContent>
    </Card>
  );
}

export function RequestLists({ ws }: { ws: RequestMoneyWorkspace }): React.JSX.Element {
  const t = useTranslations("transfers");
  return (
    <>
      <section aria-label={t("request.outgoing")} className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t("request.outgoing")}</h2>
        {ws.lists.outgoing.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("request.empty")}</EmptyTitle>
              <EmptyDescription>{t("request.description")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          ws.lists.outgoing.map((request) => (
            <RequestRow
              key={request.id}
              request={request}
              primary={
                request.status === "pending" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={ws.flow.pending}
                    onClick={() => ws.actions.cancelRequest(request.id)}
                  >
                    {t("request.cancel")}
                  </Button>
                ) : undefined
              }
            />
          ))
        )}
      </section>

      <section aria-label={t("request.incoming")} className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t("request.incoming")}</h2>
        {ws.lists.incoming.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("request.empty")}</EmptyTitle>
              <EmptyDescription>{t("request.description")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          ws.lists.incoming.map((request) => (
            <RequestRow
              key={request.id}
              request={request}
              primary={
                request.status === "pending" ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={ws.flow.pending}
                    onClick={() => ws.actions.pay(request.id)}
                  >
                    {t("request.pay")}
                  </Button>
                ) : undefined
              }
              secondary={
                request.status === "pending" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={ws.flow.pending}
                    onClick={() => ws.actions.decline(request.id)}
                  >
                    {t("request.decline")}
                  </Button>
                ) : undefined
              }
            />
          ))
        )}
      </section>
    </>
  );
}
