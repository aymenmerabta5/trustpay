import { expect, type Page } from "@playwright/test";

/** Open the mobile admin workspace and wait for its authenticated shell. */
export async function gotoMobileAdmin(page: Page): Promise<void> {
  await page.goto("/admin", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Admin", exact: true })).toBeVisible({
    timeout: 120_000,
  });
  await expect(page.getByRole("tab", { name: "Users", exact: true })).toBeVisible();
}

export async function openMobileAdminTab(page: Page, name: string): Promise<void> {
  await page.getByRole("tab", { name, exact: true }).click();
}

export function mobileQueueRow(page: Page, txnId: string) {
  return page.getByRole("button", { name: new RegExp(txnId) });
}
