import type * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SignOutButton } from "@/components/sign-out-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { useDashboardHome } from "./use-dashboard-home";
import { ActivityCard } from "./components/activity-card";
import { BalancesSection } from "./components/balances-section";
import { DashboardHero } from "./components/dashboard-hero";
import { DashboardSkeleton } from "./components/dashboard-skeleton";
import { MoreToolsCard } from "./components/more-tools-card";
import { OperationsCard } from "./components/operations-card";
import { QuickActionsCard } from "./components/quick-actions-card";
import { RecentActivityCard } from "./components/recent-activity-card";
import { SetupGuideCard } from "./components/setup-guide-card";
import { SignedOutState } from "./components/signed-out-state";

export function DashboardScreen(): React.JSX.Element {
  const model = useDashboardHome();
  const insets = useSafeAreaInsets();
  const dashboardT = useTranslations("dashboard");
  const errorsT = useTranslations("errors");
  const { identity, activity, summary, history, navigation } = model;

  if (identity.pending && !identity.user) return <DashboardSkeleton />;
  if (!identity.user) return <SignedOutState error={Boolean(identity.error)} />;

  return (
    <ScrollView
      className="flex-1 bg-background"
      refreshControl={<RefreshControl refreshing={model.refreshing} onRefresh={model.refresh} />}
      contentContainerStyle={{ paddingBottom: insets.bottom }}
    >
      <View className="gap-4 p-5">
        <View className="flex-row items-center justify-between gap-2">
          <Text accessibilityRole="header" className="text-2xl font-bold">
            {dashboardT("header.title")}
          </Text>
          <SignOutButton />
        </View>

        {identity.error ? (
          <Alert variant="destructive" accessibilityRole="alert">
            <AlertTitle>{errorsT("genericTitle")}</AlertTitle>
            <AlertDescription>{errorsT("genericDescription")}</AlertDescription>
          </Alert>
        ) : null}

        <DashboardHero
          name={identity.user.name}
          email={identity.user.email}
          roleLabel={identity.roleLabel}
          pending={identity.pending}
          t={model.t}
          onSend={navigation.openSend}
          onRequest={navigation.openRequest}
          onWallet={navigation.openWallet}
        />

        <BalancesSection
          summary={summary.data}
          pending={summary.pending}
          error={summary.error}
          locale={model.locale}
          t={model.t}
          onManage={navigation.openWallet}
          onRetry={model.refresh}
        />

        <ActivityCard
          activity={activity.data}
          pending={activity.pending}
          error={activity.error}
          currency={activity.currency}
          selectedCurrency={activity.selectedCurrency}
          currencies={activity.currencies}
          range={activity.range}
          chunks={activity.chunks}
          selectedChunk={activity.selectedChunk}
          locale={model.locale}
          t={model.t}
          onRangeChange={activity.setRange}
          onCurrencyChange={activity.setCurrency}
          onSelectChunk={activity.selectChunk}
          onRetry={model.refresh}
        />

        <RecentActivityCard
          entries={history.entries}
          pending={history.pending}
          error={history.error}
          locale={model.locale}
          t={model.t}
          onOpen={navigation.openTransaction}
          onViewAll={navigation.openTransactions}
        />

        <QuickActionsCard
          t={model.t}
          onSend={navigation.openSend}
          onRequest={navigation.openRequest}
          onWallet={navigation.openWallet}
          onTransactions={navigation.openTransactions}
          onDisputes={navigation.openDisputes}
          onSettings={navigation.openSettings}
        />

        <OperationsCard
          isAdmin={identity.isAdmin}
          t={model.t}
          onOpenAdmin={navigation.openAdmin}
          onOpenDisputes={navigation.openDisputes}
          onOpenSettings={navigation.openSettings}
        />

        <SetupGuideCard isAdmin={identity.isAdmin} onOpenAdmin={navigation.openAdmin} />

        <MoreToolsCard
          t={model.t}
          onNotifications={navigation.openNotifications}
          onAgent={navigation.openAgent}
        />
      </View>
    </ScrollView>
  );
}
