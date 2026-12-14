"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinor, type TransferItem } from "../models";
import { DetailRow } from "./detail-row";
import { StatusBadge } from "./status-badge";

export function TransferReceipt({
  transfer,
  t,
  onSendAnother,
}: {
  transfer: TransferItem;
  t: (key: string) => string;
  onSendAnother(): void;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader className="gap-2">
        <CardTitle>{t("receipt.title")}</CardTitle>
        <View className="flex-row">
          <StatusBadge status={transfer.status} t={t} />
        </View>
      </CardHeader>
      <CardContent className="gap-3">
        <DetailRow
          label={t("receipt.recipient")}
          value={transfer.recipientIdentifier ?? transfer.recipientUserId}
        />
        <DetailRow
          label={t("receipt.amount")}
          value={formatMinor(transfer.amountMinor, transfer.currency)}
        />
        <DetailRow
          label={t("receipt.fee")}
          value={formatMinor(transfer.feeMinor, transfer.currency)}
        />
        <DetailRow
          label={t("receipt.net")}
          value={formatMinor(transfer.netMinor, transfer.currency)}
        />
        <DetailRow
          label={t("receipt.reference")}
          value={transfer.ledgerTransactionId ?? transfer.id}
          selectable
        />
        {transfer.status === "held" ? (
          <Text className="text-sm text-muted-foreground">{t("receipt.heldNote")}</Text>
        ) : null}
        {transfer.note ? (
          <Text className="text-sm text-muted-foreground">{transfer.note}</Text>
        ) : null}
        <Button onPress={onSendAnother}>{t("receipt.sendAnother")}</Button>
      </CardContent>
    </Card>
  );
}
