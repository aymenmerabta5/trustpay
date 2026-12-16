import { expect, test } from "@playwright/test";
import {
  definitionValue,
  getControlState,
  gotoMissionControl,
  openRiskTab,
  updateControlState,
} from "../support/risk-control";

/**
 * Mission Control (the control-plane tier): the `/risk` shell, the live feed,
 * the versioned kill switches and the append-only audit ledger.
 *
 * The agent tiers themselves are covered by `risk-tiers.spec.ts`.
 */

test.describe("Mission Control control plane", () => {
  test("the shell renders every live tab and the overview health", async ({ page }) => {
    await gotoMissionControl(page);

    for (const name of ["Overview", "Live feed", "Approvals", "Agents", "Controls", "Audit"]) {
      await expect(page.getByRole("tab", { name, exact: true })).toBeVisible();
    }

    const panel = page.getByRole("tabpanel");
    await expect(panel.getByRole("heading", { name: "Live risk feed", level: 2 })).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Next actions", level: 3 })).toBeVisible();
    const metrics = panel.locator("section[aria-labelledby='overview-metrics']");
    for (const term of ["Agents", "Approvals", "Failed", "Spent today"]) {
      await expect(metrics.getByText(term, { exact: true })).toBeVisible();
    }
  });

  test("a kill-switch change is versioned, audited and streamed live", async ({ page }) => {
    await gotoMissionControl(page);
    const before = await getControlState(page);
    try {
      await openRiskTab(page, "Controls");
      const versionBefore = Number(await definitionValue(page, "Version"));

      const checkbox = page.getByRole("checkbox", { name: "Auto-dispatch enabled" });
      const wasChecked = await checkbox.isChecked();
      await checkbox.click();
      await page.getByLabel("Reason").fill(`E2E control roundtrip ${Date.now()}`);
      await page.getByRole("button", { name: "Save controls", exact: true }).click();

      await expect(page.getByText("Controls updated.", { exact: true })).toBeVisible();
      await expect(page.getByText(`Version: ${versionBefore + 1}`, { exact: true })).toBeVisible();
      await expect
        .poll(async () => (await getControlState(page)).autoDispatchEnabled)
        .toBe(!wasChecked);

      // The same change reaches the live feed and the audit ledger.
      await openRiskTab(page, "Live feed");
      const feed = page.getByRole("list", { name: "Live risk feed" });
      await expect(feed.getByText("Risk controls updated").last()).toBeVisible({
        timeout: 30_000,
      });

      await openRiskTab(page, "Audit");
      await expect(page.getByRole("cell", { name: /^#\d+$/ }).first()).toBeVisible();
      await expect(
        page.getByRole("cell").filter({ hasText: "control.state.updated" }).first(),
      ).toBeVisible();
    } finally {
      await updateControlState(
        page,
        { autoDispatchEnabled: before.autoDispatchEnabled },
        "E2E: restore the control state",
      );
    }
  });

  test("the live feed pauses, buffers and resumes without losing events", async ({ page }) => {
    await gotoMissionControl(page);
    const before = await getControlState(page);
    try {
      await openRiskTab(page, "Live feed");
      await expect(page.getByText("Live", { exact: true })).toBeVisible({ timeout: 60_000 });

      await page.getByRole("button", { name: "Pause", exact: true }).click();
      await expect(page.getByRole("button", { name: "Resume", exact: true })).toBeVisible();

      await updateControlState(
        page,
        { autoDispatchEnabled: !before.autoDispatchEnabled },
        "E2E: event while the feed is paused",
      );

      await expect(page.getByText(/\d+ new events/)).toBeVisible({ timeout: 30_000 });
      await page.getByRole("button", { name: "Resume", exact: true }).click();
      await expect(page.getByText("Risk controls updated").last()).toBeVisible();
    } finally {
      await updateControlState(
        page,
        { autoDispatchEnabled: before.autoDispatchEnabled },
        "E2E: restore the control state",
      );
    }
  });

  test("severity filters narrow the live feed", async ({ page }) => {
    await gotoMissionControl(page);
    await openRiskTab(page, "Live feed");

    const severity = page.getByRole("group", { name: "Severity" });
    await severity.getByRole("button", { name: "Warning", exact: true }).click();
    await expect(severity.getByRole("button", { name: "Warning", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const rows = page.getByRole("list", { name: "Live risk feed" }).locator("article");
    const count = await rows.count();
    if (count === 0) {
      await expect(page.getByText("None", { exact: true })).toBeVisible();
    } else {
      for (const row of await rows.all()) await expect(row).toContainText("Warning");
    }

    await severity.getByRole("button", { name: "All", exact: true }).click();
    await expect(severity.getByRole("button", { name: "All", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("the approvals inbox renders and filters by status", async ({ page }) => {
    await gotoMissionControl(page);
    await openRiskTab(page, "Approvals");

    await expect(page.getByRole("heading", { name: "Action approvals", level: 2 })).toBeVisible();
    await page.getByRole("combobox", { name: "Status" }).click();
    await page.getByRole("option", { name: "Proposed", exact: true }).click();

    // Either a proposed action is listed, or the documented empty state shows.
    const empty = page.getByText("No actions in this state.", { exact: true });
    const cards = page.locator("[id^='action-']");
    await expect
      .poll(async () => (await cards.count()) > 0 || (await empty.isVisible()))
      .toBe(true);
  });
});
