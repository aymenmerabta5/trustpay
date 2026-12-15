import { expect, test } from "@playwright/test";
import { cardByHeading, gotoFraudConsole } from "../support/fraud-console";

test.describe("anti-fraud operations around C1", () => {
  test("an administrator reviews a held risk event with a required note", async ({ page }) => {
    await gotoFraudConsole(page);
    const queue = cardByHeading(page, "Fraud review queue");
    const first = queue.locator("ul > li > button").first();
    await expect(first).toBeVisible({ timeout: 120_000 });
    await first.click();

    const panel = cardByHeading(page, "Review");
    await expect(panel.getByLabel("Review note")).toBeVisible();
    await panel.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(panel.getByText("A review note is required")).toBeVisible();

    await panel.getByLabel("Review note").fill("E2E: dismissed after checking the payer history.");
    const reviewed = page.waitForResponse((response) =>
      response.url().includes("/reviewRiskEvent"),
    );
    await panel.getByRole("button", { name: "Dismiss", exact: true }).click();
    expect((await reviewed).ok()).toBeTruthy();
    await expect(panel.getByText("Select a payment to review it.").first()).toBeVisible();
  });

  test("the lock panel validates and toggles an account lock", async ({ page }) => {
    await gotoFraudConsole(page);
    const panel = cardByHeading(page, "Lock account");

    await panel.getByRole("button", { name: "Lock account", exact: true }).click();
    await expect(panel.getByText("A user ID is required")).toBeVisible();

    await panel.getByRole("textbox", { name: "User ID" }).fill("trustpay_attacker");
    await panel.getByRole("textbox", { name: "Reason (optional)" }).fill("E2E lock check");
    const locked = page.waitForResponse((response) => response.url().includes("/setAccountLocked"));
    await panel.getByRole("button", { name: "Lock account", exact: true }).click();
    expect((await locked).ok()).toBeTruthy();
    await expect(panel.getByRole("button", { name: "Unlock account", exact: true })).toBeEnabled();

    const unlocked = page.waitForResponse((response) =>
      response.url().includes("/setAccountLocked"),
    );
    await panel.getByRole("textbox", { name: "User ID" }).fill("trustpay_attacker");
    await panel.getByRole("button", { name: "Unlock account", exact: true }).click();
    expect((await unlocked).ok()).toBeTruthy();
  });

  test("the blacklist adds and removes an entry", async ({ page }) => {
    await page.goto("/admin/risk-rules", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Risk rules", level: 1 })).toBeVisible({
      timeout: 240_000,
    });
    const panel = cardByHeading(page, "Blacklist");
    await expect(panel.getByRole("combobox", { name: "Entry kind" })).toBeEnabled({
      timeout: 120_000,
    });

    const value = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
    await panel.getByRole("combobox", { name: "Entry kind" }).click();
    await page.getByRole("option", { name: "IP address", exact: true }).click();
    await panel.getByRole("textbox", { name: "Value" }).fill(value);
    const added = page.waitForResponse((response) => response.url().includes("/addBlacklistEntry"));
    await panel.getByRole("button", { name: "Add entry", exact: true }).click();
    expect((await added).ok()).toBeTruthy();

    const row = panel.locator("li").filter({ hasText: value });
    await expect(row).toBeVisible();
    const removed = page.waitForResponse((response) =>
      response.url().includes("/removeBlacklistEntry"),
    );
    await row.getByRole("button", { name: "Remove", exact: true }).click();
    expect((await removed).ok()).toBeTruthy();
    await expect(row).toHaveCount(0);
  });
});
