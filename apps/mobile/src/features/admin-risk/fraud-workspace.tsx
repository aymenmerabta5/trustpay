import type * as React from "react";
import { useFraudAnalyticsQuery } from "./queries";
import { useAccountLock } from "./use-account-lock";
import { useFraudQueue } from "./use-fraud-queue";
import { FraudSection } from "./components/fraud-section";

export function FraudWorkspace(): React.JSX.Element {
  const queue = useFraudQueue();
  const lock = useAccountLock();
  const analytics = useFraudAnalyticsQuery(30);
  return (
    <FraudSection
      t={queue.t}
      locale={queue.locale}
      queue={queue}
      lock={lock}
      analytics={analytics}
    />
  );
}
