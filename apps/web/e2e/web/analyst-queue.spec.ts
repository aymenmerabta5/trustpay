import { expect, test, type Page } from "@playwright/test";
import {
  analystQueueCard,
  caseReviewCard,
  gotoFraudConsole,
  metricValue,
  metricsCard,
  openFraudTab,
  openMetricsTab,
  seedQueueItem,
  selectQueueItemByTxn,
} from "../support/fraud-console";

function simulatedLine(page: Page) {
  return metricsCard(page).getByText(/Simulated dispositions \(excluded from human metrics\):/);
}

async function readSimulatedCounts(page: Page): Promise<number[]> {
  const text = await simulatedLine(page).innerText();
  const tail = text.slice(text.indexOf(":") + 1);
  return (tail.match(/\d+/g) ?? []).map(Number);
}

test.describe("C1 analyst queue and decision log", () => {
  test.beforeEach(async ({ page }) => {
    await gotoFraudConsole(page);
  });

  test("status and source filters narrow the queue", async ({ page }) => {
    await openFraudTab(page, "Analyst queue");
    const filters = page.getByRole("group", { name: "Analyst queue" });
    const rows = analystQueueCard(page).locator("ul > li > button");

    await filters.getByRole("button", { name: "Simulated dispositions", exact: true }).click();
    await expect(
      filters.getByRole("button", { name: "Simulated dispositions", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(rows.first()).toBeVisible();
    for (const row of await rows.all()) await expect(row).toContainText("SIM");

    await filters.getByRole("button", { name: "Decided", exact: true }).click();
    await expect(rows.first()).toBeVisible();
    for (const row of await rows.all()) await expect(row).toContainText("Decided");

    await filters.getByRole("button", { name: "All", exact: true }).click();
    await expect(filters.getByRole("button", { name: "All", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("a claimed case shows its evidence and hash-chained log", async ({ page }) => {
    const seeded = await seedQueueItem(page);
    await gotoFraudConsole(page);
    await openFraudTab(page, "Analyst queue");
    await selectQueueItemByTxn(page, seeded.subjectId);

    const panel = caseReviewCard(page);
    await expect(panel.getByText("Unassigned")).toBeVisible();
    await expect(panel.getByText("sandbox", { exact: true })).toBeVisible();
    await expect(panel.getByText("Open / not final")).toBeVisible();
    await expect(panel.getByText("0.163 / 0.248")).toBeVisible();
    await expect(panel.getByText("Flagged by model", { exact: true })).toBeVisible();
    await expect(panel.getByText(/system · qr-fraud-detector/).first()).toBeVisible();
    // The log exposes the chain hash for each immutable entry.
    await expect(
      panel
        .locator("code")
        .filter({ hasText: /^[0-9a-f]{64}$/ })
        .first(),
    ).toBeVisible();

    await panel.getByRole("button", { name: "Claim", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Release", exact: true })).toBeVisible();
    await expect(panel.getByText("In review", { exact: true }).first()).toBeVisible();
  });

  test("claim then release returns an item to pending", async ({ page }) => {
    const seeded = await seedQueueItem(page);
    await gotoFraudConsole(page);
    await openFraudTab(page, "Analyst queue");
    await selectQueueItemByTxn(page, seeded.subjectId);
    const panel = caseReviewCard(page);

    await panel.getByRole("button", { name: "Claim", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Release", exact: true })).toBeVisible();
    await expect(panel.getByText("In review", { exact: true }).first()).toBeVisible();

    await panel.getByRole("button", { name: "Release", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Claim", exact: true })).toBeVisible();
  });

  test("a human confirmed-fraud disposition moves the human metric", async ({ page }) => {
    const seeded = await seedQueueItem(page);
    await gotoFraudConsole(page);
    await openMetricsTab(page);
    const before = Number(await metricValue(page, "Confirmed fraud (human)"));

    await openFraudTab(page, "Analyst queue");
    await selectQueueItemByTxn(page, seeded.subjectId);
    const panel = caseReviewCard(page);
    await panel.getByRole("button", { name: "Claim", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Release", exact: true })).toBeVisible();
    await panel.getByLabel("Analyst note").fill("E2E: payer confirmed the payment on call.");
    await panel.getByLabel("Reason codes").fill("RC_NEW_DEVICE, RC_FAILED_PINS");
    const decided = page.waitForResponse((response) =>
      response.url().includes("/setAnalystDisposition"),
    );
    await panel.getByRole("button", { name: "Record disposition", exact: true }).click();
    expect((await decided).ok()).toBeTruthy();
    await expect(panel.getByText("Fraud confirmed by a human")).toBeVisible();

    await openMetricsTab(page);
    await expect
      .poll(async () => Number(await metricValue(page, "Confirmed fraud (human)")))
      .toBe(before + 1);
  });

  test("a legitimate disposition is reported as a false alarm", async ({ page }) => {
    const seeded = await seedQueueItem(page);
    await gotoFraudConsole(page);
    await openMetricsTab(page);
    const beforeAlarms = Number(await metricValue(page, "False alarms"));

    await openFraudTab(page, "Analyst queue");
    await selectQueueItemByTxn(page, seeded.subjectId);
    const panel = caseReviewCard(page);
    await panel.getByRole("button", { name: "Claim", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Release", exact: true })).toBeVisible();
    await panel.getByRole("combobox", { name: "Disposition" }).click();
    await page.getByRole("option", { name: "Legitimate", exact: true }).click();
    await panel
      .getByLabel("Analyst note")
      .fill("E2E: customer verified; merchant receipt matched.");
    const decided = page.waitForResponse((response) =>
      response.url().includes("/setAnalystDisposition"),
    );
    await panel.getByRole("button", { name: "Record disposition", exact: true }).click();
    expect((await decided).ok()).toBeTruthy();
    await expect(panel.getByText("Legitimate per a human")).toBeVisible();

    await openMetricsTab(page);
    await expect
      .poll(async () => Number(await metricValue(page, "False alarms")))
      .toBe(beforeAlarms + 1);
    expect(await metricValue(page, "False alarms")).toBe(
      await metricValue(page, "Legitimate (human)"),
    );
  });

  test("a simulated disposition is labelled and excluded from human metrics", async ({ page }) => {
    const seeded = await seedQueueItem(page);
    await gotoFraudConsole(page);
    await openMetricsTab(page);
    const humanBefore = Number(await metricValue(page, "Confirmed fraud (human)"));
    const simulatedBefore = await readSimulatedCounts(page);

    await openFraudTab(page, "Analyst queue");
    await selectQueueItemByTxn(page, seeded.subjectId);
    const panel = caseReviewCard(page);
    await panel.getByRole("button", { name: "Claim", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Release", exact: true })).toBeVisible();
    await panel.getByRole("checkbox", { name: "Simulated disposition" }).click();
    await panel.getByLabel("Analyst note").fill("E2E: simulated demo disposition.");
    const decided = page.waitForResponse((response) =>
      response.url().includes("/setAnalystDisposition"),
    );
    await panel.getByRole("button", { name: "Record disposition", exact: true }).click();
    expect((await decided).ok()).toBeTruthy();
    await expect(panel.getByText(/Confirmed fraud · SIM/)).toBeVisible();

    await openMetricsTab(page);
    await expect
      .poll(async () => Number(await metricValue(page, "Confirmed fraud (human)")))
      .toBe(humanBefore);
    await expect
      .poll(async () => (await readSimulatedCounts(page))[0])
      .toBe(simulatedBefore[0] + 1);
  });

  test("a plain admin cannot override a disposition", async ({ page }) => {
    await openFraudTab(page, "Analyst queue");
    const filters = page.getByRole("group", { name: "Analyst queue" });
    await filters.getByRole("button", { name: "Decided", exact: true }).click();
    const firstDecided = analystQueueCard(page).locator("ul > li > button").first();
    await expect(firstDecided).toBeVisible();
    await firstDecided.click();

    const panel = caseReviewCard(page);
    await panel.getByRole("button", { name: "Override", exact: true }).click();
    await expect(panel.getByRole("alert")).toContainText(/Supervisor role is required/);
  });
});
