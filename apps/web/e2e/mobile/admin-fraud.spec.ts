import { expect, test } from "@playwright/test";
import { seedQueueItem } from "../support/fraud-console";
import { gotoMobileAdmin, mobileQueueRow, openMobileAdminTab } from "../support/mobile-admin";

test.describe("C1 on the Expo mobile web client", () => {
  test("the administrator reaches the fraud and analyst tabs", async ({ page }) => {
    await gotoMobileAdmin(page);
    for (const tab of ["Fraud review", "Analyst queue", "Risk rules"]) {
      await expect(page.getByRole("tab", { name: tab, exact: true })).toBeVisible();
    }

    await openMobileAdminTab(page, "Fraud review");
    await expect(page.getByRole("heading", { name: "Fraud review" })).toBeVisible();
    await expect(page.getByText("Fraud signals")).toBeVisible();

    await openMobileAdminTab(page, "Analyst queue");
    await expect(page.getByRole("heading", { name: "QR fraud analyst workspace" })).toBeVisible();
    await expect(page.getByText("Fraud metrics")).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "Analyst queue" })).toBeVisible();
  });

  test("a mobile analyst can claim a case and record a disposition", async ({ page }) => {
    const seeded = await seedQueueItem(page);
    await gotoMobileAdmin(page);
    await openMobileAdminTab(page, "Analyst queue");

    const row = mobileQueueRow(page, seeded.subjectId);
    await expect(row).toBeVisible({ timeout: 60_000 });
    await row.click();

    await expect(page.getByRole("heading", { name: "Case review" })).toBeVisible();
    await expect(page.getByText(seeded.subjectId).first()).toBeVisible();
    await expect(page.getByText("Thresholds (review / block)")).toBeVisible();

    await page.getByRole("button", { name: "Claim", exact: true }).click();
    await expect(page.getByRole("button", { name: "Release", exact: true })).toBeVisible({
      timeout: 30_000,
    });

    await page.getByRole("textbox", { name: "Analyst note" }).fill("E2E mobile: verified receipt.");
    await page.getByRole("textbox", { name: "Reason codes (optional)" }).fill("RC_NEW_DEVICE");
    await page.getByRole("button", { name: "Legitimate", exact: true }).click();
    await page.getByRole("button", { name: "Record disposition", exact: true }).click();

    await expect(page.getByText("Disposition set", { exact: true }).first()).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByText(/False alarms/).first()).toBeVisible();
  });

  test("status filters narrow the mobile queue", async ({ page }) => {
    const seeded = await seedQueueItem(page);
    await gotoMobileAdmin(page);
    await openMobileAdminTab(page, "Analyst queue");

    await expect(mobileQueueRow(page, seeded.subjectId)).toBeVisible({ timeout: 60_000 });
    await page.getByRole("radio", { name: "Decided", exact: true }).click();
    await expect(mobileQueueRow(page, seeded.subjectId)).toHaveCount(0);
    await page.getByRole("radio", { name: "All", exact: true }).click();
    await expect(mobileQueueRow(page, seeded.subjectId)).toBeVisible();
  });
});
