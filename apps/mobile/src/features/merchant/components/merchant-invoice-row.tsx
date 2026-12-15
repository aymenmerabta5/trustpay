import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { formatMerchantAmount, formatMerchantDate, invoiceStatusKey } from "../model";
import type { Invoice } from "../queries";
import type { MerchantTranslator } from "../use-merchant-translations";

interface MerchantInvoiceRowProps {
  invoice: Invoice;
  canPay: boolean;
  pending: boolean;
  t: MerchantTranslator;
  locale: string;
  onIssue(invoiceId: string): void;
  onVoid(invoiceId: string): void;
  onPay(invoiceId: string): void;
}

export function MerchantInvoiceRow({
  invoice,
  canPay,
  pending,
  t,
  locale,
  onIssue,
  onVoid,
  onPay,
}: MerchantInvoiceRowProps): React.JSX.Element {
  const payer = invoice.payerEmail ?? invoice.payerUserId ?? t("invoices.openPayer");
  return (
    <View className="gap-2 rounded-xl border border-border p-3">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-1">
          <Text className="font-medium" style={{ writingDirection: "ltr" }}>
            {invoice.number}
          </Text>
          <Text className="text-sm text-muted-foreground" numberOfLines={1}>
            {t("invoices.payer")}: <Text style={{ writingDirection: "ltr" }}>{payer}</Text>
          </Text>
          <Text className="text-xs text-muted-foreground">
            {formatMerchantDate(invoice.createdAt, locale)}
            {invoice.dueAt
              ? ` · ${t("invoices.due")}: ${formatMerchantDate(invoice.dueAt, locale)}`
              : ""}
          </Text>
        </View>
        <View className="items-end gap-1">
          <Text className="font-semibold">
            {formatMerchantAmount(invoice.amountMinor, invoice.currency, locale)}
          </Text>
          <Badge variant="secondary">{t(invoiceStatusKey(invoice.status))}</Badge>
        </View>
      </View>
      <Text className="text-xs text-muted-foreground">
        {t("invoices.fee")}: {formatMerchantAmount(invoice.feeMinor, invoice.currency, locale)} ·{" "}
        {t("invoices.net")}: {formatMerchantAmount(invoice.netMinor, invoice.currency, locale)}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {invoice.status === "draft" ? (
          <Button size="sm" disabled={pending} onPress={() => onIssue(invoice.id)}>
            <Text>{t("invoices.issue")}</Text>
          </Button>
        ) : null}
        {canPay ? (
          <Button size="sm" disabled={pending} onPress={() => onPay(invoice.id)}>
            <Text>{t("invoices.pay")}</Text>
          </Button>
        ) : null}
        {invoice.status === "draft" || invoice.status === "issued" ? (
          <Button size="sm" variant="outline" disabled={pending} onPress={() => onVoid(invoice.id)}>
            <Text>{t("invoices.void")}</Text>
          </Button>
        ) : null}
      </View>
    </View>
  );
}
