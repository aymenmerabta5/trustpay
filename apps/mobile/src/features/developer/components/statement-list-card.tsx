import type * as React from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { formatDate, formatMinor } from "../model";
import type { StatementsWorkspaceModel } from "../use-statements-workspace";

export function StatementListCard({
  model,
}: {
  model: StatementsWorkspaceModel;
}): React.JSX.Element {
  const { t } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("statements.monthlyTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {model.list.loading ? (
          <>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </>
        ) : model.list.error ? (
          <View className="gap-2">
            <Text accessibilityRole="alert" className="text-sm text-destructive">
              {model.list.error}
            </Text>
            <Button size="sm" variant="outline" onPress={model.list.retry}>
              <Text>{t("statements.retry")}</Text>
            </Button>
          </View>
        ) : model.list.items.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("statements.noStatements")}</Text>
        ) : (
          model.list.items.map((statement) => {
            const selected = model.detail.selectedId === statement.id;
            return (
              <Pressable
                key={statement.id}
                accessibilityRole="button"
                accessibilityState={{ selected, expanded: selected }}
                accessibilityLabel={`${statement.currency} ${t("statements.monthlyTitle")}`}
                onPress={() => model.detail.open(statement)}
                className={
                  selected
                    ? "gap-1 rounded-lg border border-primary bg-accent p-3"
                    : "gap-1 rounded-lg border border-border p-3"
                }
              >
                <View className="flex-row flex-wrap items-center gap-2">
                  <Text className="font-medium">{statement.currency}</Text>
                  <Text className="text-xs text-muted-foreground">
                    {t("statements.entries", { count: statement.entryCount })}
                  </Text>
                </View>
                <Text className="text-xs text-muted-foreground">
                  {t("statements.period", {
                    from: formatDate(statement.periodStart, model.locale),
                    to: formatDate(statement.periodEnd, model.locale),
                  })}
                </Text>
                <Text className="text-xs">
                  {t("statements.opening")}:{" "}
                  {formatMinor(statement.openingMinor, statement.currency, model.locale)} ·{" "}
                  {t("statements.closing")}:{" "}
                  {formatMinor(statement.closingMinor, statement.currency, model.locale)}
                </Text>
              </Pressable>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
