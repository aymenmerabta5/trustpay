import { expect, test } from "@playwright/test";
import {
  decisionCard,
  expectReason,
  gotoFraudConsole,
  openFraudTab,
  readDecision,
  scorePreset,
  submitScorer,
} from "../support/fraud-console";

test.describe("C1 QR detector", () => {
  test.beforeEach(async ({ page }) => {
    await gotoFraudConsole(page);
  });

  test("a low-value ordinary payment is approved", async ({ page }) => {
    await openFraudTab(page, "QR detector");
    await page.getByRole("button", { name: "Ordinary payment", exact: true }).click();
    await page.getByLabel("Amount (DZD)").fill("500");
    await submitScorer(page);

    const decision = await readDecision(page);
    expect(decision.decision).toBe("Approve");
    expect(decision.action).toBe("Approve");
    expect(decision.thresholds).toMatch(/^\d\.\d{3} \/ \d\.\d{3}$/);
  });

  test("a mid-value ordinary payment is challenged instead of approved", async ({ page }) => {
    await openFraudTab(page, "QR detector");
    await page.getByRole("button", { name: "Ordinary payment", exact: true }).click();
    // 5,000 DZD: the amount-aware cost layer prefers a step-up over approval.
    await page.getByLabel("Amount (DZD)").fill("5000");
    await submitScorer(page);

    const decision = await readDecision(page);
    expect(decision.decision).toBe("Review");
    expect(decision.action).toBe("Step-up challenge (OTP / biometric)");
    await expect(decisionCard(page).getByText("Low (1,000 – 10,000 DZD)")).toBeVisible();
    await expect(decisionCard(page).getByText("Expected cost by action (DZD)")).toBeVisible();
  });

  test("the hard case explains a small burst from a new device", async ({ page }) => {
    await scorePreset(page, "Hard case: small burst, new device");

    const decision = await readDecision(page);
    expect(decision.decision).toBe("Block");
    expect(decision.action).toBe("Block");
    for (const code of ["RC_MODEL_HIGH_SCORE", "RC_NEW_DEVICE", "RC_BURST_NEW_DEVICE"]) {
      await expectReason(page, code);
    }
    await expect(decisionCard(page).getByText("What the customer is told")).toBeVisible();
    await expect(
      decisionCard(page).getByText(
        "A review flag is a candidate caught by the system, not a confirmed fraud.",
      ),
    ).toBeVisible();
  });

  test("the SIM-swap pattern is blocked with failed-PIN reasons", async ({ page }) => {
    await scorePreset(page, "SIM-swap pattern");
    const decision = await readDecision(page);
    expect(decision.decision).toBe("Block");
    await expectReason(page, "RC_FAILED_PINS");
    await expectReason(page, "RC_SIM_SWAP_PATTERN");
    await expect(decisionCard(page).getByText("Possible SIM swap")).toBeVisible();

    // The amount-aware layer explains the chosen action in DZD.
    await expect(decisionCard(page).getByText("Medium (10,000 – 50,000 DZD)")).toBeVisible();
    await expect(decisionCard(page).getByText("Expected fraud loss")).toBeVisible();
  });
});
