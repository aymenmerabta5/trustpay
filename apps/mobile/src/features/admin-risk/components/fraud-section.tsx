import type * as React from "react";
import { View } from "react-native";
import { SectionHeading } from "@/features/admin-users/components/admin-ui";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import type { useFraudAnalyticsQuery } from "../queries";
import type { useAccountLock } from "../use-account-lock";
import type { useFraudQueue } from "../use-fraud-queue";
import { FraudAnalytics } from "./fraud-analytics";
import { FraudQueue } from "./fraud-queue";
import { LockPanel } from "./lock-panel";
import { ReviewPanel } from "./review-panel";

export function FraudSection({
  t,
  locale,
  queue,
  lock,
  analytics,
}: {
  t: AdminNativeTranslate;
  locale: string;
  queue: ReturnType<typeof useFraudQueue>;
  lock: ReturnType<typeof useAccountLock>;
  analytics: ReturnType<typeof useFraudAnalyticsQuery>;
}): React.JSX.Element {
  return (
    <View className="gap-4">
      <SectionHeading
        badge={t("common.simulated")}
        title={t("fraud.title")}
        description={t("fraud.description")}
      />
      <FraudAnalytics t={t} locale={locale} analytics={analytics} />
      <FraudQueue model={queue} />
      <ReviewPanel model={queue} />
      <LockPanel model={lock} />
    </View>
  );
}
