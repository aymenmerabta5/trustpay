"use client";
import { useState } from "react";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { useFraudAnalyticsQuery } from "./queries";
import { useAccountLock } from "./use-account-lock";
import { useFraudQueue } from "./use-fraud-queue";

export const FRAUD_TABS = ["alerts", "scorer", "queue", "metrics"] as const;
export type FraudTab = (typeof FRAUD_TABS)[number];

export function isFraudTab(value: string): value is FraudTab {
  return (FRAUD_TABS as readonly string[]).includes(value);
}

/** Console tab state plus the risk-alert models shared by the alerts tab. */
export function useFraudConsole() {
  const t = useAdminNativeT();
  const [tab, setTab] = useState<FraudTab>("alerts");
  const queue = useFraudQueue();
  const lock = useAccountLock();
  const analytics = useFraudAnalyticsQuery(30);

  return { t, tab, setTab, queue, lock, analytics };
}

export type FraudConsoleModel = ReturnType<typeof useFraudConsole>;
