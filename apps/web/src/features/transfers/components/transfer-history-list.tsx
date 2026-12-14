"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor } from "../models";
import type { SendTransferWorkspace } from "../use-send-transfer";

export function TransferHistoryList({ ws }: { ws: SendTransferWorkspace }): React.JSX.Element {
  const t = useTranslations("transfers");
  return (
    <section aria-label={t("history.title")} className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold tracking-tight">{t("history.title")}</h2>
      {ws.history.error ? (
        <Alert variant="destructive">
          <AlertDescription>{ws.history.error}</AlertDescription>
        </Alert>
      ) : null}
      {ws.history.loading && ws.history.items.length === 0 ? (
        <Skeleton className="h-24 w-full" />
      ) : ws.history.items.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("history.empty")}</EmptyTitle>
            <EmptyDescription>{t("send.description")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        ws.history.items.map((transfer) => (
          <Card key={transfer.id}>
            <CardContent className="flex flex-wrap items-center gap-3 py-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" dir="auto">
                  {transfer.recipientIdentifier ?? transfer.recipientUserId}
                </p>
                <p className="text-sm text-muted-foreground">
                  {formatMinor(transfer.amountMinor, transfer.currency)}
                  {transfer.note ? ` · ${transfer.note}` : ""}
                </p>
              </div>
              <Badge variant="secondary">{transfer.status}</Badge>
              {transfer.status === "pending" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={ws.flow.pending}
                  onClick={() => ws.history.cancelTransfer(transfer.id)}
                >
                  {t("history.cancel")}
                </Button>
              ) : null}
              {transfer.status === "held" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={ws.flow.pending}
                  onClick={() => ws.history.confirmTransfer(transfer.id)}
                >
                  {t("history.confirmReceipt")}
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ))
      )}
    </section>
  );
}
