"use client";

import { Badge } from "@/components/ui/badge";
import { BlacklistPanel } from "./components/blacklist-panel";
import { RuleEditor } from "./components/rule-editor";
import { RuleList } from "./components/rule-list";
import { useBlacklist } from "./use-blacklist";
import { useRiskRules } from "./use-risk-rules";

/** /admin/risk-rules — rule toggles, threshold editing, blacklist. */
export function RiskRulesScreen(): React.JSX.Element {
  const rules = useRiskRules();
  const blacklist = useBlacklist();
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col items-start gap-3">
        <Badge variant="secondary" className="bg-brand-soft text-brand">
          {rules.translate("common.simulated")}
        </Badge>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {rules.translate("rules.title")}
          </h1>
          <p className="max-w-[65ch] text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            {rules.translate("rules.description")}
          </p>
        </div>
      </header>
      <div className="flex flex-col gap-6">
        <RuleList
          items={rules.items}
          selectedId={rules.selected?.id ?? null}
          isLoading={rules.isLoading}
          loadErrorText={rules.loadErrorText}
          pendingRuleId={rules.pendingRuleId}
          translate={rules.translate}
          onSelect={rules.selectRule}
          onToggle={(rule) => {
            void rules.toggleRule(rule);
          }}
          onRetry={rules.retry}
        />
        {rules.selected ? <RuleEditor {...rules} /> : null}
        <BlacklistPanel {...blacklist} />
      </div>
    </main>
  );
}
