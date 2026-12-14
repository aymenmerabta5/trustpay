import "server-only";

import type { RiskPort } from "../ports";

/**
 * Wave-0 stub: allows everything. A08 replaces this with a
 * `risk_rules`-backed evaluator that writes `risk_events`.
 */
export const allowAllRiskPort: RiskPort = {
  async evaluate() {
    return { decision: "allow", score: 0, ruleHits: [] };
  },
};

export function createAllowAllRiskPort(): RiskPort {
  return allowAllRiskPort;
}
