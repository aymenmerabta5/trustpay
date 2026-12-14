import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import explainFeature from "../agent/tools/explain_trustpay_feature";
import findRoute from "../agent/tools/find_trustpay_route";
import onboardingChecklist from "../agent/tools/trustpay_onboarding_checklist";

describe("TrustPay guide tools and skill", () => {
  it("provides the trustpay-platform-guide skill", () => {
    const skillPath = join(import.meta.dir, "..", "agent", "skills", "trustpay-platform-guide.md");
    const content = readFileSync(skillPath, "utf8");
    expect(content).toContain("# TrustPay Platform Guide");
    expect(content).toContain("/wallet");
    expect(content).toContain("/merchant");
  });

  it("explains a TrustPay feature with routes and steps", async () => {
    const result = await explainFeature.execute?.(
      { feature: "wallet" },
      { toolCallId: "t1", messages: [] },
    );
    expect(result).toBeDefined();
    expect(result?.routes).toContain("/wallet");
    expect(result?.steps.length).toBeGreaterThan(0);
  });

  it("finds TrustPay routes for a user goal", async () => {
    const result = await findRoute.execute?.(
      { goal: "download pdf statement" },
      { toolCallId: "t2", messages: [] },
    );
    expect(result?.matches.some((entry) => entry.route === "/settings/statements")).toBe(true);
  });

  it("returns a role-tailored onboarding checklist", async () => {
    const result = await onboardingChecklist.execute?.(
      { role: "merchant" },
      { toolCallId: "t3", messages: [] },
    );
    expect(result?.role).toBe("Merchant");
    expect(result?.steps.some((step) => step.route === "/merchant/products")).toBe(true);
  });
});
