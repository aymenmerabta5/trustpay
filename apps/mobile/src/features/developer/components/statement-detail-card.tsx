import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { formatDate, formatMinor } from "../model";
import type { StatementsWorkspaceModel } from "../use-statements-workspace";

export function StatementDetailCard({
  model,
}: {
  model: StatementsWorkspaceModel;
}): React.JSX.Element | null {
  const { t } = model;
  const detail = model.detail.data;
  if (!model.detail.selectedId) return null;
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1 gap-1">
          <CardTitle>{t("statements.detailTitle")}</CardTitle>
          {detail ? (
            <CardDescription>
              {t("statements.period", {
                from: formatDate(detail.from, model.locale),
                to: formatDate(detail.to, model.locale),
              })}
            </CardDescription>
          ) : null}
        </View>
        <Button
          size="sm"
          variant="ghost"
          onPress={model.detail.close}
          accessibilityLabel={t("statements.detailClose")}
        >
          <Text>{t("statements.detailClose")}</Text>
        </Button>
      </CardHeader>
      <CardContent className="gap-3">
        {model.detail.loading ? (
          <>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </>
        ) : model.detail.error ? (
          <>
            <Alert accessibilityRole="alert" variant="destructive">
              <AlertDescription>{model.detail.error}</AlertDescription>
            </Alert>
            <Button variant="outline" onPress={model.detail.retry}>
              <Text>{t("statements.retry")}</Text>
            </Button>
          </>
        ) : detail ? (
          <>
            <View className="flex-row flex-wrap gap-4">
              <View className="gap-1">
                <Text className="text-xs text-muted-foreground">{t("statements.opening")}</Text>
                <Text>{formatMinor(detail.openingMinor, detail.currency, model.locale)}</Text>
              </View>
              <View className="gap-1">
                <Text className="text-xs text-muted-foreground">{t("statements.closing")}</Text>
                <Text>{formatMinor(detail.closingMinor, detail.currency, model.locale)}</Text>
              </View>
              <View className="gap-1">
                <Text className="text-xs text-muted-foreground">{t("statements.totalsIn")}</Text>
                <Text>
                  {formatMinor(detail.totalsMinor.inMinor, detail.currency, model.locale)}
                </Text>
              </View>
              <View className="gap-1">
                <Text className="text-xs text-muted-foreground">{t("statements.totalsOut")}</Text>
                <Text>
                  {formatMinor(detail.totalsMinor.outMinor, detail.currency, model.locale)}
                </Text>
              </View>
            </View>
            <Button
              variant="outline"
              onPress={() =>
                model.detail.prepareExport({
                  currency: detail.currency,
                  from: detail.from,
                  to: detail.to,
                })
              }
            >
              <Text>{t("statements.exportPeriod")}</Text>
            </Button>
            <Text className="text-sm font-semibold">{t("statements.linesTitle")}</Text>
            {detail.lines.length === 0 ? (
              <Text className="text-sm text-muted-foreground">{t("statements.linesEmpty")}</Text>
            ) : (
              detail.lines.map((line) => (
                <View key={line.id} className="gap-1 rounded-lg border border-border p-3">
                  <View className="flex-row flex-wrap items-center gap-2">
                    <Text className="flex-1 text-sm font-medium" numberOfLines={1}>
                      {line.kind}
                    </Text>
                    <Text className="text-sm">
                      {formatMinor(line.amountMinor, detail.currency, model.locale)}
                    </Text>
                  </View>
                  <Text className="text-xs text-muted-foreground">
                    {formatDate(line.createdAt, model.locale)} ·{" "}
                    {t("statements.lineMeta", {
                      balance: formatMinor(line.balanceAfterMinor, detail.currency, model.locale),
                    })}
                  </Text>
                </View>
              ))
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
