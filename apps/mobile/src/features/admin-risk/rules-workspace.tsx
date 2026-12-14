import type * as React from "react";
import { useBlacklist } from "./use-blacklist";
import { useRiskRules } from "./use-risk-rules";
import { RulesSection } from "./components/rules-section";

export function RulesWorkspace(): React.JSX.Element {
  const rules = useRiskRules();
  const blacklist = useBlacklist();
  return <RulesSection t={rules.t} rules={rules} blacklist={blacklist} />;
}
