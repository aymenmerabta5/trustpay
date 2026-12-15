import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { HISTORY_KINDS, SIMULATED_CURRENCIES } from "../model";
import type { TransactionsModel } from "../use-transactions";

export function TransactionFilters({ model }: { model: TransactionsModel }): React.JSX.Element {
  const t = model.t;
  const filters = model.filters;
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
            variant={filters.kind === "" ? "default" : "outline"}
            accessibilityState={{ selected: filters.kind === "" }}
            onPress={() => filters.setKind("")}
          >
            {t("transactions.allKinds")}
          </Button>
          {HISTORY_KINDS.map((kind) => (
            <Button
              key={kind}
              size="sm"
              variant={filters.kind === kind ? "default" : "outline"}
              accessibilityState={{ selected: filters.kind === kind }}
              onPress={() => filters.setKind(kind)}
            >
              {t(`kinds.${kind}`)}
            </Button>
          ))}
        </View>
        <Text className="text-sm font-medium">{t("transactions.currencyLabel")}</Text>
        <View className="flex-row flex-wrap gap-2">
          <Button
            size="sm"
            variant={filters.currency === "" ? "default" : "outline"}
            accessibilityState={{ selected: filters.currency === "" }}
            onPress={() => filters.setCurrency("")}
          >
            {t("transactions.allCurrencies")}
          </Button>
          {SIMULATED_CURRENCIES.map((currency) => (
            <Button
              key={currency}
              size="sm"
              variant={filters.currency === currency ? "default" : "outline"}
              accessibilityState={{ selected: filters.currency === currency }}
              onPress={() => filters.setCurrency(currency)}
            >
              {currency}
            </Button>
          ))}
        </View>
        <View className="flex-row gap-3">
          <View className="flex-1 gap-1">
            <Text className="text-sm font-medium">{t("transactions.fromLabel")}</Text>
            <Input
              value={filters.from}
              onChangeText={filters.setFrom}
              accessibilityLabel={t("transactions.fromLabel")}
              placeholder="YYYY-MM-DD"
              keyboardType="number-pad"
              returnKeyType="done"
              clearButtonMode="while-editing"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={10}
              style={{ writingDirection: "ltr" }}
            />
          </View>
          <View className="flex-1 gap-1">
            <Text className="text-sm font-medium">{t("transactions.toLabel")}</Text>
            <Input
              value={filters.to}
              onChangeText={filters.setTo}
              accessibilityLabel={t("transactions.toLabel")}
              placeholder="YYYY-MM-DD"
              keyboardType="number-pad"
              returnKeyType="done"
              clearButtonMode="while-editing"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={10}
              style={{ writingDirection: "ltr" }}
            />
          </View>
        </View>
        {filters.dateError ? (
          <Text accessibilityRole="alert" className="text-sm text-destructive">
            {filters.dateError}
          </Text>
        ) : null}
        {filters.hasActiveFilters ? (
          <Button size="sm" variant="ghost" className="self-start" onPress={filters.clear}>
            {t("transactions.clearFilters")}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
