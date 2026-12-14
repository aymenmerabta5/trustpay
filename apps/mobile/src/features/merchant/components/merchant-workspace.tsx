"use client";
import type * as React from "react";
import { ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import type { MerchantWorkspaceModel } from "../use-merchant-workspace";
import { MerchantPayoutsCard } from "./merchant-payouts-card";
import { MerchantProductsCard } from "./merchant-products-card";
import { MerchantProfileCard } from "./merchant-profile-card";
import { MerchantSalesCard } from "./merchant-sales-card";

export function MerchantWorkspace(model: MerchantWorkspaceModel): React.JSX.Element {
  const t = model.t;
  const locale = model.locale;
  const merchant = model.merchant;

  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Text className="text-2xl font-bold">{t("title")}</Text>
        <Text className="text-sm text-muted-foreground">{t("description")}</Text>

        {model.loadError ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("unavailable")}</CardTitle>
              <CardDescription>{t("unavailableDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" disabled={model.refreshing} onPress={model.refresh}>
                {t("retry")}
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {model.loading && !merchant ? (
          <>
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-40 w-full" />
          </>
        ) : !merchant && !model.loadError ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("notMerchantTitle")}</CardTitle>
              <CardDescription>{t("notMerchantDescription")}</CardDescription>
            </CardHeader>
          </Card>
        ) : merchant ? (
          <>
            <MerchantProfileCard merchant={merchant} t={t} locale={locale} />
            <MerchantProductsCard products={model.products} t={t} locale={locale} />
            <MerchantSalesCard invoices={model.invoices} t={t} locale={locale} />
            <MerchantPayoutsCard payouts={model.payouts} t={t} locale={locale} />
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}
