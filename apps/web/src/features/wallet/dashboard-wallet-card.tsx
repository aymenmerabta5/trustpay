"use client";
import type * as React from "react";
import { DashboardWalletCardView } from "./components/dashboard-wallet-card";
import { useWalletSummaryModel } from "./use-wallet-summary";

/** Dashboard summary card: composes the wallet summary hook for the dashboard screen. */
export function DashboardWalletCard(): React.JSX.Element {
  return <DashboardWalletCardView {...useWalletSummaryModel()} />;
}
