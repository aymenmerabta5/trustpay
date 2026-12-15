"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { ActivityLedger } from "./components/activity-ledger";
import { BalanceTicket } from "./components/balance-ticket";
import { DashboardFooter } from "./components/dashboard-footer";
import { DashboardHeader } from "./components/dashboard-header";
import { MoneyActions } from "./components/money-actions";
import { OperationsCard } from "./components/operations-card";
import { SecurityPanel } from "./components/security-panel";
import { UpcomingPanel } from "./components/upcoming-panel";
import { WalletsPanel } from "./components/wallets-panel";
import type { DashboardUser } from "./types";
import { useDashboardHome } from "./use-dashboard-home";

export function DashboardView({
  user,
  today,
  hour,
}: {
  user: DashboardUser;
  today: string;
  hour: number;
}): React.JSX.Element {
  const model = useDashboardHome(user);
  const t = useTranslations("dashboard");
  const name = String(model.user?.name ?? "");

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-5 py-7 sm:px-8 lg:px-10 lg:py-9">
        <DashboardHeader
          name={name}
          walletCount={model.wallets.length}
          today={today}
          hour={hour}
          pending={model.identityPending}
        />
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
              <BalanceTicket
                wallets={model.wallets}
                selectedCurrency={model.selectedCurrency}
                onSelect={model.setSelectedCurrency}
                pending={model.summaryPending}
                unavailable={model.summaryError}
              />
              <MoneyActions />
            </div>
            <ActivityLedger
              entries={model.entries}
              activity={model.activity}
              currency={model.selectedCurrency}
              pending={model.historyPending}
              unavailable={model.historyError}
            />
          </div>
          <aside className="flex min-w-0 flex-col gap-4">
            <WalletsPanel
              wallets={model.wallets}
              selectedCurrency={model.selectedCurrency}
              onSelect={model.setSelectedCurrency}
              pending={model.summaryPending}
              unavailable={model.summaryError}
            />
            <UpcomingPanel
              items={model.upcoming}
              pending={model.upcomingPending}
              unavailable={model.upcomingError}
            />
            {model.isAdmin ? <OperationsCard /> : null}
            <SecurityPanel
              twoFactorEnabled={model.security.twoFactorEnabled}
              activeSessions={model.security.activeSessions}
              pending={model.security.pending}
              unavailable={model.security.unavailable}
            />
          </aside>
        </div>
        <DashboardFooter />
        {model.loadError ? (
          <p
            role="status"
            className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          >
            {t("home.daylight.loadError")}
            <button
              type="button"
              onClick={() => void model.refresh()}
              className="font-semibold text-brand underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("home.daylight.retry")}
            </button>
          </p>
        ) : null}
      </div>
    </main>
  );
}
