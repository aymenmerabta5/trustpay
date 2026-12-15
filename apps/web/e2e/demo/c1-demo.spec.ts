import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import {
  caseReviewCard,
  decisionCard,
  gotoFraudConsole,
  openFraudTab,
  openMetricsTab,
  seedQueueItem,
  selectQueueItemByTxn,
  submitScorer,
} from "../support/fraud-console";

const MOBILE_URL = process.env.E2E_MOBILE_URL ?? "http://localhost:8081";

async function caption(page: Page, title: string, detail: string): Promise<void> {
  await page.evaluate(
    ({ title, detail }) => {
      let overlay = document.getElementById("e2e-demo-caption");
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "e2e-demo-caption";
        overlay.style.cssText = [
          "position:fixed",
          "left:24px",
          "bottom:24px",
          "z-index:2147483647",
          "max-width:560px",
          "display:flex",
          "flex-direction:column",
          "gap:4px",
          "padding:14px 18px",
          "border-radius:12px",
          "background:rgba(15,23,42,0.94)",
          "color:#f8fafc",
          "font:14px/1.45 system-ui,sans-serif",
          "box-shadow:0 12px 32px rgba(15,23,42,0.35)",
          "pointer-events:none",
        ].join(";");
        document.body.appendChild(overlay);
      }
      overlay.replaceChildren();
      const heading = document.createElement("strong");
      heading.style.cssText = "font-size:15px;color:#fbbf24";
      heading.textContent = title;
      const body = document.createElement("span");
      body.textContent = detail;
      overlay.append(heading, body);
    },
    { title, detail },
  );
  await page.waitForTimeout(1_400);
}

async function shot(page: Page, name: string): Promise<void> {
  const folder = test.info().outputPath("fraud-demo");
  await mkdir(folder, { recursive: true });
  await page.screenshot({ path: `${folder}/${name}.png`, fullPage: true });
}

test.describe("C1 automated demonstration", () => {
  test.setTimeout(900_000);

  test("QR fraud detection, analyst queue and mobile console", async ({ page, browser }) => {
    await gotoFraudConsole(page);
    await caption(
      page,
      "C1 · Instant QR payment fraud detection",
      "One payment at a time: approve, review or block, explain why, then let a human decide what was really fraud.",
    );
    await shot(page, "00-console");

    await openMetricsTab(page);
    await caption(
      page,
      "Flags are not fraud",
      "Review/block flags, human confirmations, false alarms and simulated dispositions are reported separately.",
    );
    await shot(page, "01-metrics-before");

    await openFraudTab(page, "QR detector");
    await page.getByRole("button", { name: "Ordinary payment", exact: true }).click();
    await page.getByLabel("Amount (DZD)").fill("500");
    await submitScorer(page);
    await caption(
      page,
      "Low-value ordinary payment → Approve",
      "The model score is under the review threshold and the amount-aware policy finds no cheaper step-up.",
    );
    await expect(decisionCard(page).getByText("Approve", { exact: true }).first()).toBeVisible();
    await shot(page, "02-approve");

    await page
      .getByRole("button", { name: "Hard case: small burst, new device", exact: true })
      .click();
    await submitScorer(page);
    await caption(
      page,
      "Hard case · small burst on a new device",
      "New device + 8 payments in an hour. The model blocks it, and every reason is written for an analyst, not for a data scientist.",
    );
    await expect(
      decisionCard(page).getByText("RC_BURST_NEW_DEVICE", { exact: true }),
    ).toBeVisible();
    await shot(page, "03-hard-case");

    const tampered =
      "00020101021226370015dz.com.trustpay0114meridian-store52045411530301254071501.005802DZ5914Meridian Store6005Alger6304AD17";
    await page.getByLabel("Amount (DZD)").fill("1501");
    await page.getByLabel("QR payload (optional)").fill(tampered);
    await submitScorer(page);
    await caption(
      page,
      "Tampered QR → hard reject",
      "The CRC no longer matches the payload, so the payment is blocked before the model gets a chance to be fooled.",
    );
    await expect(decisionCard(page).getByText("crc_invalid", { exact: true })).toBeVisible();
    await shot(page, "04-tampered-qr");

    const seeded = await seedQueueItem(page);
    await gotoFraudConsole(page);
    await openFraudTab(page, "Analyst queue");
    await selectQueueItemByTxn(page, seeded.subjectId);
    await caption(
      page,
      "The analyst queue",
      "The queue keeps the model snapshot, thresholds, cost estimate and reason codes next to the case.",
    );
    await shot(page, "05-queue-case");

    const panel = caseReviewCard(page);
    await panel.getByRole("button", { name: "Claim", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Release", exact: true })).toBeVisible();
    await panel
      .getByLabel("Analyst note")
      .fill("Demo: payer confirmed on call; SIM-swap signs verified.");
    await panel.getByLabel("Reason codes").fill("RC_NEW_DEVICE, RC_FAILED_PINS");
    await panel.getByRole("button", { name: "Record disposition", exact: true }).click();
    await expect(panel.getByText("Fraud confirmed by a human")).toBeVisible();
    await caption(
      page,
      "Human disposition → confirmed catch",
      "Only a human decision turns a candidate into confirmed fraud. Every action is appended to a hash-chained log.",
    );
    await shot(page, "06-confirmed-case");

    await openMetricsTab(page);
    await caption(
      page,
      "Detection and false alarms, side by side",
      "The same screen shows what the model flagged, what humans confirmed, and what was a false alarm.",
    );
    await shot(page, "07-metrics-after");

    const mobileContext = await browser.newContext({
      storageState: "e2e/.auth/admin.json",
      viewport: { width: 412, height: 915 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const mobile = await mobileContext.newPage();
    await mobile.goto(`${MOBILE_URL}/admin`, { waitUntil: "domcontentloaded" });
    await expect(mobile.getByRole("heading", { name: "Admin", exact: true })).toBeVisible({
      timeout: 120_000,
    });
    await mobile.getByRole("tab", { name: "Analyst queue", exact: true }).click();
    await expect(mobile.getByRole("heading", { name: "QR fraud analyst workspace" })).toBeVisible();
    await caption(
      mobile,
      "The same C1 queue on mobile",
      "Expo web runs the real mobile client; the analyst sees the same case, metrics and decision log.",
    );
    await shot(mobile, "08-mobile-analyst");
    await mobileContext.close();
  });
});
