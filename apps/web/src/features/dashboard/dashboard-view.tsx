"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { ActivityPanel } from "./components/activity-panel";
import { BalanceGrid } from "./components/balance-grid";
import { HomeHero } from "./components/home-hero";
import { OperationsCard } from "./components/operations-card";
import { QuickActions } from "./components/quick-actions";
import { RecentActivity } from "./components/recent-activity";
import { SetupGuide } from "./components/setup-guide";
import type { DashboardUser } from "./types";
import { useDashboardHome } from "./use-dashboard-home";

export function DashboardView({ user }: { user: DashboardUser }): React.JSX.Element {
  const model = useDashboardHome(user);
  const t = useTranslations("dashboard");
  const role = typeof model.user?.role === "string" ? model.user.role : "user";
  const roleLabel =
    role === "admin" || role === "superAdmin" ? t("identity.roleAdmin") : t("identity.roleUser");

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <HomeHero
          name={String(model.user?.name ?? "")}
          email={String(model.user?.email ?? "")}
          role={roleLabel}
          pending={model.identityPending}
        />
        <BalanceGrid summary={model.summary} pending={model.summaryPending} />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <ActivityPanel
            activity={model.activity}
            currency={model.activityCurrency}
            pending={model.activityPending}
            range={model.range}
            onRangeChange={model.setRange}
            currencies={model.currencies}
            onCurrencyChange={model.setActivityCurrency}
          />
          <OperationsCard isAdmin={model.isAdmin} />
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <RecentActivity entries={model.entries} pending={model.historyPending} />
          <QuickActions />
        </div>
        <SetupGuide user={model.user} />
        {model.identityError ? (
          <p role="status" className="text-xs leading-5 text-muted-foreground">
            {t("home.error")}
          </p>
        ) : null}
      </div>
    </main>
  );
}
