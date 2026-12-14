import { describe, expect, it } from "bun:test";
import {
  isTrustpaySectionLabel,
  TRUSTPAY_WORKSPACE_SECTIONS,
  workspaceSection,
} from "../src/features/app-shell/navigation-model";

describe("TrustPay workspace sections", () => {
  it("registers every user and admin TrustPay route exactly once", () => {
    const paths = TRUSTPAY_WORKSPACE_SECTIONS.map((entry) => entry.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain("/wallet");
    expect(paths).toContain("/transactions");
    expect(paths).toContain("/admin/fraud");
    expect(paths).toContain("/admin/audit");
  });

  it("maps TrustPay routes to their trustpay.nav labels, including subtrees", () => {
    expect(workspaceSection("/wallet")).toBe("wallet");
    expect(workspaceSection("/wallet/top-up")).toBe("wallet");
    expect(workspaceSection("/send")).toBe("send");
    expect(workspaceSection("/admin/lab")).toBe("lab");
    expect(workspaceSection("/admin/risk-rules/history")).toBe("riskRules");
  });

  it("keeps base sections intact, including /admin/users and /admin", () => {
    expect(workspaceSection("/admin/users")).toBe("admin");
    expect(workspaceSection("/admin")).toBe("admin");
    expect(workspaceSection("/dashboard")).toBe("dashboard");
    expect(workspaceSection("/")).toBeUndefined();
    expect(workspaceSection("/unknown-public")).toBeUndefined();
  });

  it("distinguishes trustpay labels from header labels", () => {
    expect(isTrustpaySectionLabel("wallet")).toBe(true);
    expect(isTrustpaySectionLabel("dashboard")).toBe(false);
    expect(isTrustpaySectionLabel("admin")).toBe(false);
  });
});
