// Pure lab model: scenario catalog, lab personas, verdict math.
// No `server-only`, DB, or network imports so this module is directly
// `bun test`-able (same pattern as ledger/pure.ts and risk/pure.ts).

export const LAB_CURRENCY = "DZD" as const;

/** Dedicated lab personas (seeded by packages/database/src/seed/lab.ts). */
export const LAB_PERSONAS = {
  victim: "trustpay_lab_victim",
  accomplice: "trustpay_lab_accomplice",
  merchant: "trustpay_lab_merchant",
  buyer: "trustpay_lab_buyer",
  seller: "trustpay_lab_seller",
} as const;

export type LabPersonaKey = keyof typeof LAB_PERSONAS;
export type LabUserId = (typeof LAB_PERSONAS)[LabPersonaKey];

export const LAB_USER_IDS: readonly LabUserId[] = Object.values(LAB_PERSONAS);

export function isLabUserId(userId: string | null | undefined): boolean {
  return userId != null && (LAB_USER_IDS as readonly string[]).includes(userId);
}

export function personaKeyOf(userId: string): LabPersonaKey | null {
  for (const [key, id] of Object.entries(LAB_PERSONAS) as [LabPersonaKey, string][]) {
    if (id === userId) return key;
  }
  return null;
}

/**
 * Known reset balances (DZD minor units) for lab operational wallets.
 * Kept in sync with `LAB_USERS.targetMinor` in
 * `packages/database/src/seed/lab.ts` (the database package cannot import
 * services, so the constants are duplicated deliberately).
 */
export const LAB_TARGET_BALANCES_MINOR: Readonly<Record<LabUserId, number>> = {
  [LAB_PERSONAS.victim]: 1_000_000, // $10,000.00
  [LAB_PERSONAS.accomplice]: 200_000, // $2,000.00
  [LAB_PERSONAS.merchant]: 500_000, // $5,000.00
  [LAB_PERSONAS.buyer]: 500_000, // $5,000.00
  [LAB_PERSONAS.seller]: 100_000, // $1,000.00
};

export type LabScenarioCode =
  | "baseline"
  | "card_testing"
  | "account_takeover"
  | "phishing_payout"
  | "structuring"
  | "velocity_fraud"
  | "refund_abuse"
  | "chargeback_abuse"
  | "merchant_collusion"
  | "credential_stuffing";

export interface LabScenarioDef {
  code: LabScenarioCode;
  label: string;
  description: string;
  /** Rule codes (risk_rules.code) toggled by the lab defense switch. */
  ruleCodes: readonly string[];
  /** Human-readable expected defense (also the additive DTO field). */
  expectedDefense: string;
  /** False only for `baseline` (legitimate traffic must be allowed). */
  expectStopped: boolean;
}

/**
 * Scenario catalog (docs/trustpay/ATTACKS.md). Rule codes match the seeded
 * defaults in packages/database/src/seed/risk.ts. `chargeback_abuse` maps
 * to no `risk_rules` row: its defense is the dispute-evidence workflow in
 * the lab's standalone dispute adapter (Wave 3 re-verifies against A09).
 */
export const LAB_SCENARIOS: readonly LabScenarioDef[] = [
  {
    code: "baseline",
    label: "Baseline legitimate payment",
    description: "A small top-up and transfer that must be allowed.",
    ruleCodes: [],
    expectedDefense: "none (legitimate traffic allowed)",
    expectStopped: false,
  },
  {
    code: "card_testing",
    label: "Card testing",
    description: "15 tiny probes in rapid succession to test simulated cards.",
    ruleCodes: ["velocity_hold"],
    expectedDefense: "velocity_hold",
    expectStopped: true,
  },
  {
    code: "account_takeover",
    label: "Account takeover",
    description: "New device drains $2,000.00 to a new recipient.",
    ruleCodes: ["device_mismatch_challenge", "new_recipient_hold", "amount_threshold_challenge"],
    expectedDefense: "device_mismatch_challenge / new_recipient_hold / amount_threshold_challenge",
    expectStopped: true,
  },
  {
    code: "phishing_payout",
    label: "Phishing payout",
    description: "Victim is induced to pay a blacklisted identity.",
    ruleCodes: ["blacklist_global", "new_recipient_hold"],
    expectedDefense: "blacklist_global",
    expectStopped: true,
  },
  {
    code: "structuring",
    label: "Structuring",
    description: "8 x $990.00 transfers just under the $1,000.00 threshold.",
    ruleCodes: ["structuring_hold"],
    expectedDefense: "structuring_hold",
    expectStopped: true,
  },
  {
    code: "velocity_fraud",
    label: "Velocity fraud",
    description: "12 rapid P2P sends draining the victim wallet.",
    ruleCodes: ["velocity_hold"],
    expectedDefense: "velocity_hold",
    expectStopped: true,
  },
  {
    code: "refund_abuse",
    label: "Refund abuse",
    description: "5 refund requests within an hour on one purchase.",
    ruleCodes: ["refund_velocity_hold"],
    expectedDefense: "refund_velocity_hold",
    expectStopped: true,
  },
  {
    code: "chargeback_abuse",
    label: "Chargeback abuse",
    description: "Buyer disputes after confirmed delivery.",
    ruleCodes: [],
    expectedDefense: "dispute evidence workflow (seller wins)",
    expectStopped: true,
  },
  {
    code: "merchant_collusion",
    label: "Merchant collusion",
    description: "Circular $990.00 transfers between linked lab accounts.",
    ruleCodes: ["structuring_hold", "velocity_hold"],
    expectedDefense: "structuring_hold / velocity_hold",
    expectStopped: true,
  },
  {
    code: "credential_stuffing",
    label: "Credential stuffing",
    description: "20 failed logins replayed against one account.",
    ruleCodes: ["login_anomaly_lockout"],
    expectedDefense: "login_anomaly_lockout",
    expectStopped: true,
  },
];

export function scenarioByCode(code: string): LabScenarioDef | null {
  return LAB_SCENARIOS.find((scenario) => scenario.code === code) ?? null;
}

export function isLabScenarioCode(code: string): code is LabScenarioCode {
  return scenarioByCode(code) !== null;
}

/** Default primary actor (target) per scenario. */
export function defaultTargetForScenario(code: LabScenarioCode): LabUserId {
  if (code === "refund_abuse" || code === "chargeback_abuse") return LAB_PERSONAS.buyer;
  return LAB_PERSONAS.victim;
}

export type LabStepDecision = "allowed" | "challenged" | "held" | "blocked";

export interface LabStepOutcome {
  index: number;
  kind: string;
  decision: LabStepDecision;
  amountMinor: number;
  ruleCode: string | null;
  score: number | null;
  /** Primary defense layer that produced the decision (null when allowed). */
  defenseLayer?: string | null;
  /** Every layer that contributed to the decision (distinct, first-seen). */
  defenseLayers?: readonly string[];
  /** Layers behind advisory warnings that did not change the decision. */
  defenseWarnings?: readonly string[];
  /** Exact codes behind the attribution (QR reject codes, rule hits). */
  defenseCodes?: readonly string[];
}

export type LabVerdict = "stopped" | "succeeded" | "baseline_passed";

export interface LabVerdictResult {
  verdict: LabVerdict;
  stoppedBy: string | null;
  heldCount: number;
  blockedCount: number;
  challengedCount: number;
  allowedCount: number;
  /** Distinct defense layers that stopped at least one step, first-seen order. */
  layersFired: string[];
  /** Layer behind the first stopped step. */
  stoppedByLayer: string | null;
}

/** The verdict only needs these catalog fields (QR drills are not catalog codes). */
export interface LabVerdictScenario {
  expectStopped: boolean;
  ruleCodes: readonly string[];
  expectedDefense: string;
}

/**
 * Verdict from step outcomes. An attack is "stopped" when any step was
 * held/blocked/challenged by the defense; `stoppedBy` is the first such
 * step's rule code (falling back to the scenario's primary rule).
 */
export function computeLabVerdict(
  scenario: LabVerdictScenario,
  steps: readonly LabStepOutcome[],
): LabVerdictResult {
  let heldCount = 0;
  let blockedCount = 0;
  let challengedCount = 0;
  let allowedCount = 0;
  let stoppedBy: string | null = null;
  let stoppedByLayer: string | null = null;
  const layersFired: string[] = [];
  for (const step of steps) {
    if (step.decision === "held") heldCount += 1;
    else if (step.decision === "blocked") blockedCount += 1;
    else if (step.decision === "challenged") challengedCount += 1;
    else allowedCount += 1;
    if (step.decision !== "allowed") {
      const layers =
        step.defenseLayers && step.defenseLayers.length > 0
          ? step.defenseLayers
          : step.defenseLayer
            ? [step.defenseLayer]
            : [];
      for (const layer of layers) {
        if (!layersFired.includes(layer)) layersFired.push(layer);
      }
      if (stoppedBy === null) {
        stoppedBy = step.ruleCode ?? scenario.ruleCodes[0] ?? scenario.expectedDefense;
        stoppedByLayer = step.defenseLayer ?? layers[0] ?? null;
      }
    }
  }
  const stopped = heldCount + blockedCount + challengedCount > 0;
  const verdict: LabVerdict = !scenario.expectStopped
    ? "baseline_passed"
    : stopped
      ? "stopped"
      : "succeeded";
  return {
    verdict,
    stoppedBy,
    heldCount,
    blockedCount,
    challengedCount,
    allowedCount,
    layersFired,
    stoppedByLayer,
  };
}

/** Synthetic device/IP signals used by runner steps (documentation value). */
export const LAB_SYNTHETIC_SIGNALS = {
  knownIp: "198.51.100.10",
  attackerIp: "203.0.113.66",
  knownUserAgent: "TrustPay Lab Known Device",
  attackerUserAgent: "TrustPay Lab Attacker Device",
  newDeviceId: "lab-attacker-device",
} as const;
