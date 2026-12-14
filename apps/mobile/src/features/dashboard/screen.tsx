import * as React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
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
  const dashboardT = useTranslations("dashboard");
  const errorsT = useTranslations("errors");

  if (model.identityPending && !model.user) return <DashboardSkeleton />;
  if (!model.user) return <SignedOutState error={Boolean(model.identityError)} />;

  return (
    <ScrollView
      className="flex-1 bg-background"
      refreshControl={<RefreshControl refreshing={model.refreshing} onRefresh={model.refresh} />}
    >
      <View className="gap-4 p-5">
        <View className="flex-row items-center justify-between gap-2">
          <Text accessibilityRole="header" className="text-2xl font-bold">
            {dashboardT("header.title")}
          </Text>
          <SignOutButton />
        </View>

        {model.identityError ? (
          <Alert variant="destructive" accessibilityRole="alert">
            <AlertTitle>{errorsT("genericTitle")}</AlertTitle>
            <AlertDescription>{errorsT("genericDescription")}</AlertDescription>
          </Alert>
        ) : null}

        <DashboardHero
          name={model.user.name}
          email={model.user.email}
          roleLabel={model.roleLabel}
          pending={model.identityPending}
          t={model.t}
          onSend={model.openSend}
          onRequest={model.openRequest}
          onWallet={model.openWallet}
        />

        <BalancesSection
          summary={model.summary}
          pending={model.summaryPending}
          error={model.summaryError}
          locale={model.locale}
          t={model.t}
          onManage={model.openWallet}
          onRetry={model.refresh}
        />

        <ActivityCard
          activity={model.activity}
          pending={model.activityPending}
          error={model.activityError}
          currency={model.activityCurrency}
          range={model.range}
          chunks={model.chunks}
          selectedChunk={model.selectedChunk}
          locale={model.locale}
          t={model.t}
          onRangeChange={model.setRange}
          onSelectChunk={model.selectChunk}
          onRetry={model.refresh}
        />

        <RecentActivityCard
          entries={model.entries}
          pending={model.historyPending}
          error={model.historyError}
          locale={model.locale}
          t={model.t}
          onOpen={model.openTransaction}
          onViewAll={model.openTransactions}
        />

        <QuickActionsCard
          t={model.t}
          onSend={model.openSend}
          onRequest={model.openRequest}
          onWallet={model.openWallet}
          onTransactions={model.openTransactions}
          onDisputes={model.openDisputes}
          onSettings={model.openSettings}
        />

        <OperationsCard
          isAdmin={model.isAdmin}
          t={model.t}
          onOpenAdmin={model.openAdmin}
          onOpenDisputes={model.openDisputes}
          onOpenSettings={model.openSettings}
        />

        <SetupGuideCard isAdmin={model.isAdmin} onOpenAdmin={model.openAdmin} />

        <MoreToolsCard
          t={model.t}
          onNotifications={model.openNotifications}
          onJobs={model.openJobs}
          onAgent={model.openAgent}
        />
      </View>
    </ScrollView>
  );
}
