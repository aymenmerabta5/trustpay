import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SendFlow, SendFormValues } from "../models";
import { DetailRow } from "./detail-row";

export function SendReview({
  form,
  flow,
  t,
}: {
  form: SendFormValues;
  flow: SendFlow;
  t: (key: string) => string;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("send.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        <DetailRow label={t("send.recipientLabel")} value={form.recipientIdentifier} />
        <DetailRow label={t("send.amountLabel")} value={form.formattedAmount ?? "—"} ltr />
        <DetailRow label={t("send.currencyLabel")} value={form.currency} ltr />
        {form.isCrossCurrency ? (
          <DetailRow label={t("send.recipientCurrencyLabel")} value={form.recipientCurrency} ltr />
        ) : null}
        {form.isCrossCurrency ? (
          <Text className="text-sm text-muted-foreground">{t("send.fxFeeNote")}</Text>
        ) : null}
        <View className="flex-row gap-2">
          <Button variant="outline" className="flex-1" disabled={flow.pending} onPress={flow.back}>
            {t("send.back")}
          </Button>
          <Button
            className="flex-1"
            disabled={flow.pending}
            isLoading={flow.pending}
            onPress={flow.submit}
          >
            {flow.pending ? t("send.sending") : t("send.confirmSend")}
          </Button>
        </View>
      </CardContent>
    </Card>
  );
}
