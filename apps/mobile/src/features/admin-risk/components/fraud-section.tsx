import type * as React from "react";
import { View } from "react-native";
import { SectionHeading } from "@/features/admin-users/components/admin-ui";
import { useAccountLock } from "../use-account-lock";
import { useFraudQueue } from "../use-fraud-queue";
import { FraudAnalytics } from "./fraud-analytics";
import { FraudQueue } from "./fraud-queue";
import { LockPanel } from "./lock-panel";
import { ReviewPanel } from "./review-panel";

export function FraudSection(): React.JSX.Element {
  const model = useFraudQueue();
  const lock = useAccountLock();
  return (
    <View className="gap-4">
      <SectionHeading
        badge={model.t("common.simulated")}
        title={model.t("fraud.title")}
        description={model.t("fraud.description")}
      />
      <FraudAnalytics />
      <FraudQueue model={model} />
      <ReviewPanel model={model} />
      <LockPanel model={lock} />
    </View>
  );
}
