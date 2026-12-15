import { expect, test, type Page } from "@playwright/test";
import {
  decisionCard,
  gotoFraudConsole,
  openFraudTab,
  readDecision,
  submitScorer,
} from "../support/fraud-console";

const VALID_DYNAMIC_QR =
  "00020101021226370015dz.com.trustpay0114meridian-store52045411530301254071500.005802DZ5914Meridian Store6005Alger6304AD17";
const STATIC_QR =
  "00020101021126370015dz.com.trustpay0114meridian-store5204541153030125406800.005802DZ5914Meridian Store6005Alger6304348F";
const URL_QR = "https://pay.example-secure.test/checkout?to=M-9999&amount=4200";

async function scoreQr(
  page: Page,
  input: { amount: string; payload: string; source?: "Camera" | "Gallery" | "URL" },
): Promise<void> {
  await openFraudTab(page, "QR detector");
  await page.getByLabel("Amount (DZD)").fill(input.amount);
  await page.getByLabel("QR payload (optional)").fill(input.payload);
  if (input.source) {
    await page.getByRole("combobox", { name: "QR source" }).click();
    await page.getByRole("option", { name: input.source, exact: true }).click();
  }
  await submitScorer(page);
}

test.describe("C1 QR payload verification", () => {
  test.beforeEach(async ({ page }) => {
    await gotoFraudConsole(page);
  });

  test("a valid dynamic QR resolves the seeded merchant and bound amount", async ({ page }) => {
    await scoreQr(page, { amount: "1500", payload: VALID_DYNAMIC_QR });

    const card = decisionCard(page);
    await expect(card.getByText("QR verification")).toBeVisible();
    await expect(card.getByText("Meridian Store")).toBeVisible();
    await expect(card.getByText("Dynamic QR", { exact: true })).toBeVisible();
    await expect(card.getByText(/Bound amount:/)).toBeVisible();
    await expect(card.getByText("Hard rejects")).toHaveCount(0);
  });

  test("a gallery scan is a warning, not a hard reject", async ({ page }) => {
    await scoreQr(page, {
      amount: "1500",
      payload: VALID_DYNAMIC_QR,
      source: "Gallery",
    });

    const card = decisionCard(page);
    await expect(card.getByText("Warnings")).toBeVisible();
    await expect(card.getByText("gallery_scan", { exact: true })).toBeVisible();
    await expect(card.getByText("Hard rejects")).toHaveCount(0);
  });

  test("a tampered payload fails the CRC and is blocked", async ({ page }) => {
    const tampered = VALID_DYNAMIC_QR.replace("254071500.00", "254071501.00");
    await scoreQr(page, { amount: "1501", payload: tampered });

    const decision = await readDecision(page);
    expect(decision.decision).toBe("Block");
    await expect(decisionCard(page).getByText("Hard rejects")).toBeVisible();
    await expect(decisionCard(page).getByText("crc_invalid", { exact: true })).toBeVisible();
  });

  test("a URL masquerading as a payment QR is a hard reject", async ({ page }) => {
    await scoreQr(page, { amount: "4200", payload: URL_QR, source: "URL" });

    const decision = await readDecision(page);
    expect(decision.decision).toBe("Block");
    await expect(decisionCard(page).getByText("url_scheme", { exact: true })).toBeVisible();
  });

  test("a static merchant QR is surfaced as static", async ({ page }) => {
    await scoreQr(page, { amount: "800", payload: STATIC_QR });

    const card = decisionCard(page);
    await expect(card.getByText("Static QR", { exact: true })).toBeVisible();
    await expect(card.getByText("RC_QR_STATIC_CODE", { exact: true })).toBeVisible();
  });
});
