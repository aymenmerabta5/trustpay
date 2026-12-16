import { expect, test, type Page } from "@playwright/test";
import { seedQueueItem } from "../support/fraud-console";
import {
  gotoMissionControl,
  openRiskTab,
  riskControlRpc,
  updateControlState,
  withControlState,
} from "../support/risk-control";
import {
  approvalInStatus,
  callRiskTool,
  seedTier2Run,
  startJobsSupervisor,
  stopJobsSupervisor,
  waitForApprovalStatus,
} from "../support/risk-harness";

/**
 * Tier 2 → human approval → executor → revocation, in the browser.
 *
 * The Eve dispatcher is a fail-closed stub in this deployment, so the harness
 * side of the session is played by a fixture: a real running run row bound to a
 * real queue subject, and real signed tool calls through the internal gateway.
 * Approval, execution, cancellation and revocation are the product's own paths.
 *
 * Prerequisite: a migrated and seeded database (the executor job schedule is
 * created by `bun run seed:trustpay`), plus the repository `.env.local`.
 */

interface Tier2Subject {
  queueId: string;
  runId: string;
  harnessSessionId: string;
}

async function seedTier2Subject(page: Page): Promise<Tier2Subject> {
  const seeded = await seedQueueItem(page);
  expect(seeded.queueId).not.toBeNull();
  const queueId = seeded.queueId as string;
  const run = seedTier2Run(queueId);
  return run;
}

/**
 * Expand the approval card that owns `actionId`. The inbox refetches on every
 * status change, so retry across the list instead of trusting one click.
 */
async function openActionDetails(page: Page, actionId: string) {
  const details = page.locator(`#action-${actionId}`);
  await expect(async () => {
    if (await details.isVisible()) return;
    const cards = page.getByRole("button", { name: /Request human review/ });
    const count = await cards.count();
    for (let index = 0; index < count; index += 1) {
      const card = cards.nth(index);
      if ((await card.getAttribute("aria-expanded")) !== "true") await card.click();
      if (await details.isVisible()) return;
    }
    await expect(details).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  return details;
}

async function approveInInbox(page: Page, actionId: string): Promise<void> {
  await openRiskTab(page, "Approvals");
  const details = await openActionDetails(page, actionId);
  await details.getByLabel("Reason").fill("E2E: approving the agent's human-review request.");
  await details.getByRole("button", { name: "Approve", exact: true }).click();
}

/** Deny proposals left behind by an earlier failed run so selection is unambiguous. */
async function denyLeftoverProposals(page: Page): Promise<void> {
  const result = await riskControlRpc<{ items: { id: string }[] }>(page, "listApprovals", {
    status: "proposed",
    limit: 50,
  });
  for (const item of result.items) {
    await riskControlRpc(page, "denyAction", {
      actionId: item.id,
      reason: "E2E: stale proposal cleanup",
    });
  }
}

async function cancelInRunDrawer(page: Page, queueId: string, tier: "Tier 2" | "Tier 3") {
  await openRiskTab(page, "Agents");
  const row = page.getByRole("row").filter({ hasText: queueId }).first();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Open", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Run detail" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Reason").fill("E2E: the run is no longer needed");
  await dialog.getByRole("button", { name: "Cancel run", exact: true }).click();
  await expect(dialog.getByText(`${tier} · Cancelled`)).toBeVisible({ timeout: 60_000 });
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
}

test.describe("Tier 2 agent actions", () => {
  test("a proposal is approved, executed and revoked", async ({ page }) => {
    test.setTimeout(600_000);
    await gotoMissionControl(page);
    await denyLeftoverProposals(page);
    let jobs: ReturnType<typeof startJobsSupervisor> | null = null;
    const rpc = (method: string, input: Record<string, unknown> = {}) =>
      riskControlRpc<unknown>(page, method, input);

    try {
      await withControlState(
        page,
        { agentsEnabled: true, tier2Enabled: true, actionsEnabled: true },
        "E2E: enable Tier 2 actions",
        async () => {
          // A real Tier 0/1 subject, then a running Tier 2 harness session on it.
          const subject = await seedTier2Subject(page);

          // The harness asks for a human through the signed internal gateway.
          const call = await callRiskTool(page, {
            harnessSessionId: subject.harnessSessionId,
            callId: `e2e-call-${Date.now()}`,
            tool: "risk_request_human",
            input: { reason: "E2E: the agent asks a human to confirm the case." },
          });
          expect(call.status, JSON.stringify(call.envelope)).toBe(200);
          expect(call.envelope.ok).toBe(true);
          const actionId = call.envelope.data?.taskId;
          expect(typeof actionId).toBe("string");

          // Fresh screen state: the run and the proposal were created after load.
          await page.reload({ waitUntil: "domcontentloaded" });
          await expect(
            page.getByRole("heading", { name: "Mission Control", level: 1 }),
          ).toBeVisible();

          // The run ledger recorded the tool call and the proposal.
          await openRiskTab(page, "Agents");
          const runRow = page.getByRole("row").filter({ hasText: subject.queueId }).first();
          await expect(runRow).toBeVisible();
          await runRow.getByRole("button", { name: "Open", exact: true }).click();
          const runDialog = page.getByRole("dialog", { name: "Run detail" });
          await expect(runDialog.getByText("risk_request_human").first()).toBeVisible();
          await runDialog.getByRole("button", { name: "Close", exact: true }).click();

          // Human approval in the approvals inbox.
          await approveInInbox(page, actionId as string);
          await waitForApprovalStatus(rpc, actionId as string, "approved", 60_000);

          // The real executor job performs the approved action.
          jobs = startJobsSupervisor();
          await waitForApprovalStatus(rpc, actionId as string, "executed", 180_000);

          // The browser shows the receipt and offers the revocation.
          await page.getByRole("combobox", { name: "Status" }).click();
          await page.getByRole("option", { name: "Executed", exact: true }).click();
          const executedCard = page.getByRole("button", { name: /Request human review/ }).first();
          await expect(executedCard).toBeVisible();
          await executedCard.click();
          const executedDetails = page.locator(`#action-${actionId as string}`);
          await executedDetails
            .getByLabel("Reason")
            .fill("E2E: revoking the executed human-review request.");
          await executedDetails.getByRole("button", { name: "Revoke", exact: true }).click();
          await waitForApprovalStatus(rpc, actionId as string, "revoked", 60_000);

          await page.getByRole("combobox", { name: "Status" }).click();
          await page.getByRole("option", { name: "Revoked", exact: true }).click();
          const revokedDetails = await openActionDetails(page, actionId as string);
          // The status badge lives on the disclosure button, not in the details.
          await expect(page.locator("li").filter({ has: revokedDetails })).toContainText("Revoked");
        },
      );
    } finally {
      stopJobsSupervisor(jobs);
    }
  });

  test("a disabled gateway refuses the tool and a cancelled run never executes", async ({
    page,
  }) => {
    test.setTimeout(600_000);
    await gotoMissionControl(page);
    await denyLeftoverProposals(page);
    let jobs: ReturnType<typeof startJobsSupervisor> | null = null;
    const rpc = (method: string, input: Record<string, unknown> = {}) =>
      riskControlRpc<unknown>(page, method, input);

    try {
      await withControlState(
        page,
        { agentsEnabled: true, tier2Enabled: true, actionsEnabled: true },
        "E2E: enable Tier 2 actions for the safety path",
        async () => {
          const subject = await seedTier2Subject(page);

          // Kill switch at the tool gateway: actions off means no proposal.
          await updateControlState(page, { actionsEnabled: false }, "E2E: disable actions");
          const refused = await callRiskTool(page, {
            harnessSessionId: subject.harnessSessionId,
            callId: `e2e-refused-${Date.now()}`,
            tool: "risk_request_human",
            input: { reason: "E2E: this call must be refused by the gateway." },
          });
          expect(refused.status).toBe(403);
          expect(refused.envelope.ok).toBe(false);
          expect(refused.envelope.error?.code).toBe("RISK_AGENT_DISABLED");
          await updateControlState(page, { actionsEnabled: true }, "E2E: re-enable actions");

          // A real proposal, then a human approval...
          const call = await callRiskTool(page, {
            harnessSessionId: subject.harnessSessionId,
            callId: `e2e-call-${Date.now()}`,
            tool: "risk_request_human",
            input: { reason: "E2E: the agent asks a human to confirm the case." },
          });
          expect(call.status, JSON.stringify(call.envelope)).toBe(200);
          const actionId = call.envelope.data?.taskId as string;
          expect(typeof actionId).toBe("string");
          await page.reload({ waitUntil: "domcontentloaded" });
          await approveInInbox(page, actionId);
          await waitForApprovalStatus(rpc, actionId, "approved", 60_000);

          // ...does not survive cancelling the run: the executor supersedes it.
          await cancelInRunDrawer(page, subject.queueId, "Tier 2");
          jobs = startJobsSupervisor();
          await waitForApprovalStatus(rpc, actionId, "superseded", 180_000);
          expect(await approvalInStatus(rpc, actionId, "executed")).toBe(false);
        },
      );
    } finally {
      stopJobsSupervisor(jobs);
    }
  });
});
