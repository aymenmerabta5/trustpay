import { expect, test } from "@playwright/test";
import {
  caseReviewCard,
  decisionCard,
  gotoFraudConsole,
  openFraudTab,
  readDecision,
  seedQueueItem,
  selectQueueItemByTxn,
  submitScorer,
} from "../support/fraud-console";
import {
  gotoMissionControl,
  openRiskTab,
  sweepWindow,
  withControlState,
} from "../support/risk-control";

/**
 * Tier walk: Tier 0 (deterministic hard reject) → Tier 1 (model + policy +
 * analyst queue) → Tier 3 (population sweep run ledger).
 *
 * Tier 2 and the human action gateway live in `risk-agent-actions.spec.ts`,
 * because they need the signed harness fixture.
 */

const TAMPERED_QR =
  "00020101021226370015dz.com.trustpay0114meridian-store52045411530301254071501.005802DZ5914Meridian Store6005Alger6304AD17";

test.describe("risk tiers", () => {
  test("Tier 0 rejects a tampered QR and Tier 1 queues the risky payment", async ({ page }) => {
    await gotoFraudConsole(page);

    // Tier 0: the deterministic QR integrity check decides before the model.
    await openFraudTab(page, "QR detector");
    await page.getByLabel("Amount (DZD)").fill("1501");
    await page.getByLabel("QR payload (optional)").fill(TAMPERED_QR);
    await submitScorer(page);
    await expect(decisionCard(page).getByText("Hard rejects")).toBeVisible();
    await expect(decisionCard(page).getByText("crc_invalid", { exact: true })).toBeVisible();
    expect((await readDecision(page)).decision).toBe("Block");

    // Tier 1: the same payment path scores and enqueues a case for a human.
    const seeded = await seedQueueItem(page);
    expect(seeded.queueId).not.toBeNull();
    // Reload so the queue panel reads the newly created item.
    await gotoFraudConsole(page);
    await openFraudTab(page, "Analyst queue");
    await selectQueueItemByTxn(page, seeded.subjectId);
    await expect(
      caseReviewCard(page).getByText(seeded.subjectId, { exact: true }).first(),
    ).toBeVisible();
    await expect(
      caseReviewCard(page)
        .getByText(/system · qr-fraud-detector/)
        .first(),
    ).toBeVisible();
  });

  test("a Tier 3 sweep is requested, listed and cancelled through Mission Control", async ({
    page,
  }) => {
    await gotoMissionControl(page);
    await withControlState(
      page,
      { agentsEnabled: true, tier3Enabled: true },
      "E2E: enable Tier 3 for the sweep lifecycle",
      async () => {
        await openRiskTab(page, "Agents");
        const { windowStart, windowEnd } = sweepWindow();
        await page.getByRole("textbox", { name: "Window start" }).fill(windowStart);
        await page.getByRole("textbox", { name: "Window end" }).fill(windowEnd);
        await page
          .getByRole("textbox", { name: "Reason" })
          .fill("E2E: nightly queue hygiene sweep");
        await page.getByRole("button", { name: "Start sweep", exact: true }).click();

        const receipt = page.getByRole("status").filter({ hasText: "Start sweep:" });
        await expect(receipt).toBeVisible();
        const runId = (await receipt.innerText()).split(":").at(-1)?.trim() ?? "";
        expect(runId).not.toBe("");

        // The run ledger is newest-first, so the first Tier 3 row is this run.
        const row = page.getByRole("row").filter({ hasText: "Tier 3" }).first();
        await expect(row).toContainText("Queued");
        await row.getByRole("button", { name: "Open", exact: true }).click();

        const dialog = page.getByRole("dialog", { name: "Run detail" });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText("Tier 3 · Queued")).toBeVisible();

        // A run is cancelled with a reviewed reason, never a one-click row action.
        await dialog.getByLabel("Reason").fill("E2E: the sweep is no longer needed");
        await dialog.getByRole("button", { name: "Cancel run", exact: true }).click();
        await expect(dialog.getByText("Tier 3 · Cancelled")).toBeVisible({ timeout: 60_000 });
        await dialog.getByRole("button", { name: "Close", exact: true }).click();
        // The row behind the modal is inert while the drawer is open.
        await expect(page.getByRole("row").filter({ hasText: "Tier 3" }).first()).toContainText(
          "Cancelled",
        );
      },
    );
  });

  test("the Tier 3 kill switch refuses a sweep through the browser", async ({ page }) => {
    await gotoMissionControl(page);
    await withControlState(
      page,
      { agentsEnabled: true, tier3Enabled: false },
      "E2E: exercise the Tier 3 kill switch",
      async () => {
        await openRiskTab(page, "Agents");
        const { windowStart, windowEnd } = sweepWindow();
        await page.getByRole("textbox", { name: "Window start" }).fill(windowStart);
        await page.getByRole("textbox", { name: "Window end" }).fill(windowEnd);
        await page.getByRole("textbox", { name: "Reason" }).fill("E2E: sweep while Tier 3 is off");
        await page.getByRole("button", { name: "Start sweep", exact: true }).click();

        const alert = page.getByRole("alert").filter({ hasText: "The action failed" });
        await expect(alert).toBeVisible();
        await expect(alert).toContainText(/Tier 3 agents are disabled/);
      },
    );
  });
});
