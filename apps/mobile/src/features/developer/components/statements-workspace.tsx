"use client";
import type * as React from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { formatDate, formatMinor } from "../model";
import { SignInRequired } from "./sign-in-required";
import type { StatementsWorkspaceModel } from "../use-statements-workspace";

export function StatementsWorkspace(model: StatementsWorkspaceModel): React.JSX.Element {
  const { t } = model;
  const common = useTranslations("common");
  const router = useRouter();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/settings"));
  const detail = model.detail;

  if (model.sessionPending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel={common("loading")} />
      </View>
    );
  }
  if (!model.signedIn) {
    return <SignInRequired title={t("signInRequired")} action={t("signIn")} />;
  }

  return (
    <KeyboardAvoidingView
      className="flex-1"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={model.refreshing} onRefresh={model.refresh} />}
      >
        <View className="w-full max-w-[760px] gap-4 self-center p-5">
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onPress={goBack}
            accessibilityLabel={common("back")}
          >
            <Text>← {common("back")}</Text>
          </Button>
          <Text accessibilityRole="header" className="text-2xl font-bold">
            {t("statements.title")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("statements.description")}</Text>

          {model.error || model.statementsError ? (
            <Alert accessibilityRole="alert" variant="destructive">
              <AlertTitle>{t("errorTitle")}</AlertTitle>
              <AlertDescription>{model.error ?? model.statementsError}</AlertDescription>
            </Alert>
          ) : null}
          {model.validationError ? (
            <Alert accessibilityRole="alert" variant="destructive">
              <AlertDescription>{model.validationError}</AlertDescription>
            </Alert>
          ) : null}
          {model.notice ? (
            <Alert>
              <AlertTitle>{t("statements.exportTitle")}</AlertTitle>
              <AlertDescription>{model.notice}</AlertDescription>
            </Alert>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>{t("statements.exportTitle")}</CardTitle>
              <CardDescription>{t("statements.exportDescription")}</CardDescription>
            </CardHeader>
            <CardContent className="gap-3">
              <Text className="text-sm font-medium">{t("statements.currency")}</Text>
              <Input
                value={model.currency}
                onChangeText={(value) => model.setCurrency(value.toUpperCase())}
                placeholder={t("statements.currencyPlaceholder")}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={3}
                editable={!model.pending}
                style={{ textAlign: "left" }}
                accessibilityLabel={t("statements.currency")}
              />
              <Text className="text-sm font-medium">{t("statements.from")}</Text>
              <Input
                value={model.from}
                onChangeText={model.setFrom}
                placeholder={t("statements.datePlaceholder")}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={10}
                editable={!model.pending}
                style={{ textAlign: "left" }}
                accessibilityLabel={t("statements.from")}
              />
              <Text className="text-sm font-medium">{t("statements.to")}</Text>
              <Input
                value={model.to}
                onChangeText={model.setTo}
                placeholder={t("statements.datePlaceholder")}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={10}
                editable={!model.pending}
                style={{ textAlign: "left" }}
                accessibilityLabel={t("statements.to")}
              />
              <Button
                disabled={model.pending}
                isLoading={model.pending}
                onPress={model.submitExport}
              >
                <Text>{t("statements.export")}</Text>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("statements.monthlyTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="gap-2">
              {model.loading ? (
                <>
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </>
              ) : model.statements.length === 0 ? (
                <Text className="text-sm text-muted-foreground">
                  {t("statements.noStatements")}
                </Text>
              ) : (
                model.statements.map((statement) => {
                  const selected = model.selectedStatementId === statement.id;
                  return (
                    <Pressable
                      key={statement.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected, expanded: selected }}
                      accessibilityLabel={`${statement.currency} ${t("statements.monthlyTitle")}`}
                      onPress={() => model.openStatement(statement)}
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

          {model.selectedStatementId ? (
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
                  onPress={model.closeStatement}
                  accessibilityLabel={t("statements.detailClose")}
                >
                  <Text>{t("statements.detailClose")}</Text>
                </Button>
              </CardHeader>
              <CardContent className="gap-3">
                {model.detailLoading ? (
                  <>
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </>
                ) : model.detailError ? (
                  <>
                    <Alert accessibilityRole="alert" variant="destructive">
                      <AlertDescription>{model.detailError}</AlertDescription>
                    </Alert>
                    <Button variant="outline" onPress={model.retryDetail}>
                      <Text>{t("statements.retry")}</Text>
                    </Button>
                  </>
                ) : detail ? (
                  <>
                    <View className="flex-row flex-wrap gap-4">
                      <View className="gap-1">
                        <Text className="text-xs text-muted-foreground">
                          {t("statements.opening")}
                        </Text>
                        <Text>
                          {formatMinor(detail.openingMinor, detail.currency, model.locale)}
                        </Text>
                      </View>
                      <View className="gap-1">
                        <Text className="text-xs text-muted-foreground">
                          {t("statements.closing")}
                        </Text>
                        <Text>
                          {formatMinor(detail.closingMinor, detail.currency, model.locale)}
                        </Text>
                      </View>
                      <View className="gap-1">
                        <Text className="text-xs text-muted-foreground">
                          {t("statements.totalsIn")}
                        </Text>
                        <Text>
                          {formatMinor(detail.totalsMinor.inMinor, detail.currency, model.locale)}
                        </Text>
                      </View>
                      <View className="gap-1">
                        <Text className="text-xs text-muted-foreground">
                          {t("statements.totalsOut")}
                        </Text>
                        <Text>
                          {formatMinor(detail.totalsMinor.outMinor, detail.currency, model.locale)}
                        </Text>
                      </View>
                    </View>
                    <Button
                      variant="outline"
                      onPress={() =>
                        model.prepareExport({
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
                      <Text className="text-sm text-muted-foreground">
                        {t("statements.linesEmpty")}
                      </Text>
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
                              balance: formatMinor(
                                line.balanceAfterMinor,
                                detail.currency,
                                model.locale,
                              ),
                            })}
                          </Text>
                        </View>
                      ))
                    )}
                  </>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
