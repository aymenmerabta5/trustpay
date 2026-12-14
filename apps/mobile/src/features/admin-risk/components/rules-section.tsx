import type * as React from "react";
import { View } from "react-native";
import { SectionHeading } from "@/features/admin-users/components/admin-ui";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import type { useBlacklist } from "../use-blacklist";
import type { useRiskRules } from "../use-risk-rules";
import { BlacklistPanel } from "./blacklist-panel";
import { RuleEditor } from "./rule-editor";
import { RuleList } from "./rule-list";

export function RulesSection({
  t,
  rules,
  blacklist,
}: {
  t: AdminNativeTranslate;
  rules: ReturnType<typeof useRiskRules>;
  blacklist: ReturnType<typeof useBlacklist>;
}): React.JSX.Element {
  return (
    <View className="gap-4">
      <SectionHeading
        badge={t("common.simulated")}
        title={t("rules.title")}
        description={t("rules.description")}
      />
      <RuleList model={rules} />
      {rules.selected ? <RuleEditor model={rules} /> : null}
      <BlacklistPanel model={blacklist} />
    </View>
  );
}
