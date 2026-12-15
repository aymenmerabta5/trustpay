import { expect, test, type Route } from "@playwright/test";
import {
  cardByHeading,
  gotoFraudConsole,
  metricValue,
  metricsCard,
  openMetricsTab,
} from "../support/fraud-console";

test.describe("C1 fraud console shell", () => {
  test("anonymous visitors are sent to sign in", async ({ browser }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await page.goto("/admin/fraud", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/auth\/sign-in/, { timeout: 240_000, waitUntil: "domcontentloaded" });
    await context.close();
  });

  test("the administrator sees the four C1 tabs and the simulated badge", async ({ page }) => {
    await gotoFraudConsole(page);
    await expect(page.getByText("Simulated — no real money")).toBeVisible();
    for (const name of ["Risk alerts", "QR detector", "Analyst queue", "Metrics"]) {
      await expect(page.getByRole("tab", { name, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("tab", { name: "Risk alerts", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("pending risk reads render panel-shaped skeletons", async ({ page }) => {
    const slow = async (route: Route) => {
      await new Promise((resolve) => setTimeout(resolve, 4_000));
      await route.continue();
    };
    await page.route("**/api/rpc/payments/risk/getAnalytics", slow);
    await page.route("**/api/rpc/payments/risk/listFraudQueue", slow);
    await page.goto("/admin/fraud", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Fraud review queue", level: 1 })).toBeVisible({
      timeout: 240_000,
    });

    const signals = cardByHeading(page, "Fraud signals");
    // Four stat tiles plus the chart placeholder, matching the loaded panel.
    await expect(signals.locator("dl > div")).toHaveCount(4);
    await expect(signals.locator('[data-slot="skeleton"]').last()).toBeVisible();
    const queue = cardByHeading(page, "Fraud review queue");
    await expect(queue.locator('[data-slot="skeleton"]').first()).toBeVisible();
    await expect(queue.locator('[data-slot="skeleton"]')).toHaveCount(0, { timeout: 60_000 });
  });

  test("metrics keep flags, human outcomes and simulated dispositions apart", async ({ page }) => {
    await gotoFraudConsole(page);
    await openMetricsTab(page);

    await expect(
      metricsCard(page).getByRole("heading", { name: "Human dispositions only", level: 3 }),
    ).toBeVisible();
    await expect(metricsCard(page).getByText(/Simulated dispositions \(excluded/)).toBeVisible();

    // A review flag is a candidate, not a confirmed fraud: the human tiles are
    // separate from the model counts.
    const confirmed = await metricValue(page, "Confirmed fraud (human)");
    const legitimate = await metricValue(page, "Legitimate (human)");
    const falseAlarms = await metricValue(page, "False alarms");
    expect(confirmed).toMatch(/^\d+$/);
    expect(legitimate).toMatch(/^\d+$/);
    expect(falseAlarms).toBe(legitimate);

    // Benchmark values come from the model bundle, not the demo database.
    expect(await metricValue(page, "Test PR-AUC")).toBe("0.93137");
    expect(await metricValue(page, "Test ROC-AUC")).toBe("0.98739");
    expect(await metricValue(page, "No-scenario ablation PR-AUC")).toBe("0.79855");
    await expect(metricsCard(page).getByText(/quote the no-scenario number/)).toBeVisible();
  });
});
