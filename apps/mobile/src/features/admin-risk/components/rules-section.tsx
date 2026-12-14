import type * as React from "react";
import { View } from "react-native";
import { SectionHeading } from "@/features/admin-users/components/admin-ui";
import { useBlacklist } from "../use-blacklist";
import { useRiskRules } from "../use-risk-rules";
import { BlacklistPanel } from "./blacklist-panel";
import { RuleEditor } from "./rule-editor";
import { RuleList } from "./rule-list";

export function RulesSection(): React.JSX.Element {
  const rules = useRiskRules();
  const blacklist = useBlacklist();
  return (
    <View className="gap-4">
      <SectionHeading
        badge={rules.t("common.simulated")}
        title={rules.t("rules.title")}
        description={rules.t("rules.description")}
      />
      <RuleList model={rules} />
      {rules.selected ? <RuleEditor model={rules} /> : null}
      <BlacklistPanel model={blacklist} />
    </View>
  );
}
