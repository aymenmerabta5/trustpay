"use client";
import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { formatMerchantAmount, formatMerchantDate } from "../model";
import type { Invoice } from "../queries";
import type { MerchantTranslator } from "../use-merchant-translations";

interface MerchantSalesCardProps {
  invoices: Invoice[];
  t: MerchantTranslator;
  locale: string;
}

export function MerchantSalesCard({
  invoices,
  t,
  locale,
}: MerchantSalesCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("sales.title")}</CardTitle>
        <CardDescription>{t("sales.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {invoices.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("sales.empty")}</Text>
        ) : (
          invoices.map((invoice) => (
            <View key={invoice.id} className="gap-1 border-b pb-3 last:border-b-0">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="font-medium">{invoice.number}</Text>
                <Text className="font-semibold">
                  {formatMerchantAmount(invoice.netMinor, invoice.currency, locale)}
                </Text>
              </View>
              <Text className="text-xs text-muted-foreground">
                {t("sales.gross")}:{" "}
                {formatMerchantAmount(invoice.amountMinor, invoice.currency, locale)} ·{" "}
                {t("sales.fee")}: {formatMerchantAmount(invoice.feeMinor, invoice.currency, locale)}{" "}
                · {invoice.status}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {formatMerchantDate(invoice.createdAt, locale)}
              </Text>
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
