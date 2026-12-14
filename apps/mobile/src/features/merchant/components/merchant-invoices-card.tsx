import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { Invoice } from "../queries";
import type { MerchantInvoicesModel } from "../use-merchant-invoices";
import type { MerchantTranslator } from "../use-merchant-translations";
import { MerchantErrorAlert } from "./merchant-error-alert";
import { MerchantInvoiceRow } from "./merchant-invoice-row";

interface MerchantInvoicesCardProps {
  invoices: Invoice[];
  model: MerchantInvoicesModel;
  t: MerchantTranslator;
  locale: string;
}

export function MerchantInvoicesCard({
  invoices,
  model,
  t,
  locale,
}: MerchantInvoicesCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-1">
            <CardTitle>{t("invoices.title")}</CardTitle>
            <CardDescription>{t("invoices.description")}</CardDescription>
          </View>
          <Button size="sm" disabled={model.pending} onPress={() => model.setInvoiceOpen(true)}>
            <Text>{t("invoices.create")}</Text>
          </Button>
        </View>
      </CardHeader>
      <CardContent className="gap-3">
        <MerchantErrorAlert t={t} message={model.formError} />
        {invoices.length === 0 ? (
          <View className="gap-1">
            <Text className="font-medium">{t("invoices.empty")}</Text>
            <Text className="text-sm text-muted-foreground">{t("invoices.emptyDescription")}</Text>
          </View>
        ) : (
          invoices.map((invoice) => (
            <MerchantInvoiceRow
              key={invoice.id}
              invoice={invoice}
              canPay={model.canPayInvoice(invoice)}
              pending={model.pending}
              t={t}
              locale={locale}
              onIssue={model.issueInvoice}
              onVoid={model.voidInvoice}
              onPay={model.payInvoice}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}
