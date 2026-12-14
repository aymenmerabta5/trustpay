"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinor, type TransferItem } from "../models";

export function TransferReceipt({
  transfer,
  onSendAnother,
}: {
  transfer: TransferItem;
  onSendAnother(): void;
}): React.JSX.Element {
  const t = useTranslations("transfers");
  const statusKey = `status.${transfer.status}` as "status.completed";
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("receipt.title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{t("receipt.status")}</dt>
            <dd>
              <Badge variant="secondary">{t(statusKey)}</Badge>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("receipt.recipient")}</dt>
            <dd dir="auto">{transfer.recipientIdentifier ?? transfer.recipientUserId}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("receipt.amount")}</dt>
            <dd>{formatMinor(transfer.amountMinor, transfer.currency)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("receipt.fee")}</dt>
            <dd>{formatMinor(transfer.feeMinor, transfer.currency)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("receipt.net")}</dt>
            <dd>{formatMinor(transfer.netMinor, transfer.currency)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("receipt.reference")}</dt>
            <dd className="break-all">
              <code dir="ltr">{transfer.ledgerTransactionId ?? transfer.id}</code>
            </dd>
          </div>
        </dl>
        {transfer.status === "held" ? (
          <p className="text-sm text-muted-foreground">{t("receipt.heldNote")}</p>
        ) : null}
        {transfer.note ? (
          <p className="text-sm text-muted-foreground" dir="auto">
            {transfer.note}
          </p>
        ) : null}
        <Button type="button" className="w-fit" onClick={onSendAnother}>
          {t("receipt.sendAnother")}
        </Button>
      </CardContent>
    </Card>
  );
}
