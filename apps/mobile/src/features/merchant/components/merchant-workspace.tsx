"use client";
import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import type { MerchantWorkspaceModel } from "../use-merchant-workspace";
import { MerchantInvoiceSheet } from "./merchant-invoice-sheet";
import { MerchantInvoicesCard } from "./merchant-invoices-card";
import { MerchantOnboardingCard } from "./merchant-onboarding-card";
import { MerchantPayoutSheet } from "./merchant-payout-sheet";
import { MerchantPayoutsCard } from "./merchant-payouts-card";
import { MerchantProductCreateSheet } from "./merchant-product-create-sheet";
import { MerchantProductEditSheet } from "./merchant-product-edit-sheet";
import { MerchantProductsCard } from "./merchant-products-card";
import { MerchantProfileCard } from "./merchant-profile-card";
import { MerchantProfileSheet } from "./merchant-profile-sheet";
import { MerchantSignInRequired } from "./merchant-sign-in-required";

function MerchantWorkspaceSkeleton(): React.JSX.Element {
  return (
    <View className="gap-4" accessibilityState={{ busy: true }}>
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-40 w-full" />
    </View>
  );
}

export function MerchantWorkspace(model: MerchantWorkspaceModel): React.JSX.Element {
  const t = model.t;
  const locale = model.locale;
  const merchant = model.merchant;
  const insets = useSafeAreaInsets();

  if (model.sessionPending) {
    return (
      <View className="flex-1 bg-background p-5">
        <MerchantWorkspaceSkeleton />
      </View>
    );
  }
  if (!model.signedIn) {
    return <MerchantSignInRequired t={t} />;
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ paddingBottom: insets.bottom }}
      refreshControl={
        <RefreshControl refreshing={model.refreshing} onRefresh={() => void model.refresh()} />
      }
    >
      <View className="w-full max-w-[960px] self-center gap-4 p-5">
        <View className="gap-1">
          <Text accessibilityRole="header" className="text-2xl font-bold">
            {t("title")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("description")}</Text>
        </View>

        {model.loadError ? (
          <Alert variant="destructive" accessibilityRole="alert" className="gap-1">
            <AlertTitle>{t("unavailable")}</AlertTitle>
            <AlertDescription>{t("unavailableDescription")}</AlertDescription>
            <Button
              className="mt-2 self-start"
              size="sm"
              variant="outline"
              disabled={model.refreshing}
              onPress={() => void model.refresh()}
            >
              <Text>{t("retry")}</Text>
            </Button>
          </Alert>
        ) : null}

        {model.loading && !merchant ? (
          <MerchantWorkspaceSkeleton />
        ) : !merchant ? (
          <MerchantOnboardingCard model={model.profile} t={t} />
        ) : (
          <>
            <MerchantProfileCard merchant={merchant} model={model.profile} t={t} locale={locale} />
            <MerchantProductsCard
              products={model.productList}
              model={model.products}
              t={t}
              locale={locale}
            />
            <MerchantInvoicesCard
              invoices={model.invoiceList}
              model={model.invoices}
              t={t}
              locale={locale}
            />
            <MerchantPayoutsCard
              payouts={model.payoutList}
              model={model.payouts}
              t={t}
              locale={locale}
            />
          </>
        )}

        <MerchantProfileSheet model={model.profile} t={t} />
        <MerchantProductCreateSheet model={model.products} t={t} />
        <MerchantProductEditSheet model={model.products} t={t} />
        <MerchantInvoiceSheet model={model.invoices} products={model.productList} t={t} />
        <MerchantPayoutSheet model={model.payouts} t={t} locale={locale} />
      </View>
    </ScrollView>
  );
}
