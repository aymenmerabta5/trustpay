import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { HISTORY_KINDS, SIMULATED_CURRENCIES } from "../model";
import type { TransactionsModel } from "../use-transactions";

export function TransactionFilters({ model }: { model: TransactionsModel }): React.JSX.Element {
  const t = model.t;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("transactions.filters")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        <Text className="text-sm font-medium">{t("transactions.kindLabel")}</Text>
        <View className="flex-row flex-wrap gap-2">
          <Button
            size="sm"
            variant={model.kind === "" ? "default" : "outline"}
            accessibilityState={{ selected: model.kind === "" }}
            onPress={() => model.setKind("")}
          >
            {t("transactions.allKinds")}
          </Button>
          {HISTORY_KINDS.map((kind) => (
            <Button
              key={kind}
              size="sm"
              variant={model.kind === kind ? "default" : "outline"}
              accessibilityState={{ selected: model.kind === kind }}
              onPress={() => model.setKind(kind)}
            >
              {t(`kinds.${kind}`)}
            </Button>
          ))}
        </View>
        <Text className="text-sm font-medium">{t("transactions.currencyLabel")}</Text>
        <View className="flex-row flex-wrap gap-2">
          <Button
            size="sm"
            variant={model.currency === "" ? "default" : "outline"}
            accessibilityState={{ selected: model.currency === "" }}
            onPress={() => model.setCurrency("")}
          >
            {t("transactions.allCurrencies")}
          </Button>
          {SIMULATED_CURRENCIES.map((currency) => (
            <Button
              key={currency}
              size="sm"
              variant={model.currency === currency ? "default" : "outline"}
              accessibilityState={{ selected: model.currency === currency }}
              onPress={() => model.setCurrency(currency)}
            >
              {currency}
            </Button>
          ))}
        </View>
        <View className="flex-row gap-3">
          <View className="flex-1 gap-1">
            <Text className="text-sm font-medium">{t("transactions.fromLabel")}</Text>
            <Input
              value={model.from}
              onChangeText={model.setFrom}
              accessibilityLabel={t("transactions.fromLabel")}
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={10}
            />
          </View>
          <View className="flex-1 gap-1">
            <Text className="text-sm font-medium">{t("transactions.toLabel")}</Text>
            <Input
              value={model.to}
              onChangeText={model.setTo}
              accessibilityLabel={t("transactions.toLabel")}
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={10}
            />
          </View>
        </View>
        {model.dateError ? (
          <Text accessibilityRole="alert" className="text-sm text-destructive">
            {model.dateError}
          </Text>
        ) : null}
      </CardContent>
    </Card>
  );
}
