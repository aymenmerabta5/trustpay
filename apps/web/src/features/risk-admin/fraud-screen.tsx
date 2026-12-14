"use client";

import { Badge } from "@/components/ui/badge";
import { FraudInsights } from "./components/fraud-insights";
import { FraudQueue } from "./components/fraud-queue";
import { LockPanel } from "./components/lock-panel";
import { ReviewPanel } from "./components/review-panel";
import { useAccountLock } from "./use-account-lock";
import { useFraudAnalytics } from "./use-fraud-analytics";
import { useFraudQueue } from "./use-fraud-queue";

/** /admin/fraud — held/challenged queue with approve/reject review. */
export function FraudScreen(): React.JSX.Element {
  const fraud = useFraudQueue();
  const lock = useAccountLock();
  const analytics = useFraudAnalytics();
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col items-start gap-3">
        <Badge variant="secondary" className="bg-brand-soft text-brand">
          {fraud.translate("common.simulated")}
        </Badge>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {fraud.translate("fraud.title")}
          </h1>
          <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            {fraud.translate("fraud.description")}
          </p>
        </div>
      </header>
      <FraudInsights {...analytics} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <FraudQueue
          items={fraud.items}
          selectedId={fraud.selected?.id ?? null}
          isLoading={fraud.isLoading}
          loadErrorText={fraud.loadErrorText}
          translate={fraud.translate}
          locale={fraud.locale}
          onSelect={(event) => fraud.selectEvent(event.id)}
          onRetry={fraud.retry}
        />
        <div className="flex flex-col gap-6">
          <ReviewPanel {...fraud} />
          <LockPanel {...lock} />
        </div>
      </div>
    </main>
  );
}
