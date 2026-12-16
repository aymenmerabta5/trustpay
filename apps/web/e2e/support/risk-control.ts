import { expect, type Page } from "@playwright/test";

/**
 * Shared helpers for the Mission Control (`/risk`) E2E specs.
 *
 * Browser interactions go through roles and accessible names; control-plane
 * setup/teardown uses the same authenticated oRPC transport the screen uses, so
 * a test never reaches into the database for the parts the product exposes.
 */

export interface RiskControlState {
  agentsEnabled: boolean;
  tier2Enabled: boolean;
  tier3Enabled: boolean;
  actionsEnabled: boolean;
  autoDispatchEnabled: boolean;
  maxConcurrentRuns: number;
  maxRunsPerHour: number;
  dailyBudgetMinor: number;
  spentTodayMinor: number;
  version: number;
  updatedBy: string;
  updatedAt: string;
  reason: string | null;
}

export type RiskControlPatch = Partial<
  Pick<
    RiskControlState,
    | "agentsEnabled"
    | "tier2Enabled"
    | "tier3Enabled"
    | "actionsEnabled"
    | "autoDispatchEnabled"
    | "maxConcurrentRuns"
    | "maxRunsPerHour"
    | "dailyBudgetMinor"
  >
>;

export interface RiskAgentRunDto {
  id: string;
  tier: "tier2" | "tier3";
  trigger: string;
  status: string;
  subjectType: string | null;
  subjectId: string | null;
  address: string;
}

/** Navigate to Mission Control and wait for the guarded screen. */
export async function gotoMissionControl(page: Page): Promise<void> {
  await page.goto("/risk", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Mission Control", level: 1 })).toBeVisible({
    timeout: 240_000,
  });
}

export async function openRiskTab(page: Page, name: string): Promise<void> {
  const tab = page.getByRole("tab", { name, exact: true });
  // The tabs are client-rendered: a click that lands before hydration is lost,
  // so retry the click until the tab actually becomes selected.
  await expect(async () => {
    if ((await tab.getAttribute("aria-selected")) !== "true") await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

/** Call one `payments.risk.control.*` procedure through the real oRPC route. */
export async function riskControlRpc<T>(
  page: Page,
  method: string,
  input: Record<string, unknown> = {},
): Promise<T> {
  const origin = new URL(page.url()).origin;
  const response = await page.context().request.post(`/api/rpc/payments/risk/control/${method}`, {
    data: { json: input },
    headers: { origin },
    timeout: 180_000,
  });
  expect(response.ok(), `${method}: ${await response.text()}`).toBeTruthy();
  const payload = (await response.json()) as { json: T };
  return payload.json;
}

export async function getControlState(page: Page): Promise<RiskControlState> {
  return riskControlRpc<RiskControlState>(page, "getState");
}

export async function updateControlState(
  page: Page,
  patch: RiskControlPatch,
  reason: string,
): Promise<RiskControlState> {
  const current = await getControlState(page);
  return riskControlRpc<RiskControlState>(page, "updateState", {
    expectedVersion: current.version,
    patch,
    reason,
  });
}

/**
 * Apply `patch` for the duration of `body`, then restore every touched field.
 * Control state is a process-wide singleton, so a failing test must not leak a
 * disabled tier into the rest of the suite.
 */
export async function withControlState(
  page: Page,
  patch: RiskControlPatch,
  reason: string,
  body: () => Promise<void>,
): Promise<void> {
  const before = await getControlState(page);
  const restore = Object.fromEntries(
    Object.keys(patch).map((key) => [key, before[key as keyof RiskControlPatch]]),
  ) as RiskControlPatch;
  await updateControlState(page, patch, reason);
  try {
    await body();
  } finally {
    await updateControlState(page, restore, "E2E: restore the control state");
  }
}

/** Read one `<dt>` value from the `<dl>` that follows it. */
export async function definitionValue(page: Page, term: string): Promise<string> {
  const dt = page
    .locator("dt")
    .filter({ hasText: new RegExp(`^${escapeRegExp(term)}$`) })
    .first();
  return (await dt.locator("xpath=following-sibling::dd[1]").innerText()).trim();
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Current ISO window used by the Tier 3 sweep form (yesterday → now). */
export function sweepWindow(): { windowStart: string; windowEnd: string } {
  const end = new Date();
  const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
  return { windowStart: start.toISOString(), windowEnd: end.toISOString() };
}
