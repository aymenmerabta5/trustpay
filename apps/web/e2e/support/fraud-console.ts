import { expect, type Locator, type Page } from "@playwright/test";

export const ADMIN_CREDENTIALS = {
  email: "admin@trustpay.test",
  password: "TrustPay123!",
} as const;

export type ScorerPreset =
  | "Ordinary payment"
  | "Hard case: small burst, new device"
  | "SIM-swap pattern"
  | "New device + merchant burst";

export interface DecisionSnapshot {
  decision: string;
  action: string;
  score: string;
  thresholds: string;
}

export interface ScoredPayment {
  assessmentId: string;
  queueId: string | null;
  decision: "approve" | "review" | "block";
  action: "approve" | "review" | "challenge" | "hold" | "block";
  score: number;
}

export function cardByHeading(page: Page, heading: string): Locator {
  return page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByRole("heading", { name: heading, level: 2, exact: true }) });
}

export function decisionCard(page: Page): Locator {
  return cardByHeading(page, "Decision");
}

export function analystQueueCard(page: Page): Locator {
  return cardByHeading(page, "Analyst queue");
}

export function caseReviewCard(page: Page): Locator {
  return cardByHeading(page, "Case review");
}

export function metricsCard(page: Page): Locator {
  return cardByHeading(page, "Fraud metrics");
}

/** Navigate to the C1 console and wait for hydration (the lock form enables last). */
export async function gotoFraudConsole(page: Page): Promise<void> {
  await page.goto("/admin/fraud", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Fraud review queue", level: 1 })).toBeVisible({
    timeout: 240_000,
  });
  await expect(page.getByRole("textbox", { name: "User ID" })).toBeEnabled({
    timeout: 120_000,
  });
}

export async function openFraudTab(page: Page, name: string): Promise<void> {
  const tab = page.getByRole("tab", { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
}

export async function submitScorer(page: Page): Promise<void> {
  const scored = page.waitForResponse(
    (response) => response.url().includes("/payments/risk/scoreQrPayment"),
    { timeout: 180_000 },
  );
  await page.getByRole("button", { name: "Score payment", exact: true }).click();
  const response = await scored;
  expect(response.ok(), await response.text()).toBeTruthy();
  await expect(decisionCard(page).getByText(/Fraud score:/)).toBeVisible();
}

export async function scorePreset(page: Page, preset: ScorerPreset): Promise<void> {
  await openFraudTab(page, "QR detector");
  await page.getByRole("button", { name: preset, exact: true }).click();
  await submitScorer(page);
}

export async function readDecision(page: Page): Promise<DecisionSnapshot> {
  const card = decisionCard(page);
  const badges = card.locator('[data-slot="badge"]');
  const thresholdRow = card
    .locator("dt")
    .filter({ hasText: "Review / block thresholds" })
    .locator("xpath=following-sibling::dd[1]");
  return {
    decision: (await badges.nth(0).innerText()).trim(),
    action: (await badges.nth(1).innerText()).trim(),
    score: (await card.getByText(/Fraud score:/).innerText()).trim(),
    thresholds: (await thresholdRow.innerText()).trim(),
  };
}

export async function expectReason(page: Page, code: string): Promise<void> {
  await expect(decisionCard(page).getByText(code, { exact: true })).toBeVisible();
}

function uniqueSubject(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
}

/**
 * Create a queue item through the real RPC. New device + failed PINs is a
 * rule-guaranteed block, so the test never depends on the model's mood.
 */
export async function seedQueueItem(
  page: Page,
  overrides: Record<string, unknown> = {},
): Promise<ScoredPayment & { subjectId: string }> {
  const subjectId = uniqueSubject("E2E-QR");
  const origin = page.url().startsWith("http") ? new URL(page.url()).origin : undefined;
  const response = await page.context().request.post("/api/rpc/payments/risk/scoreQrPayment", {
    data: {
      json: {
        subjectId,
        amountDzd: 45_000,
        channel: "mobile",
        merchantWilaya: "Alger",
        payerHomeWilaya: "Alger",
        ipWilaya: "Alger",
        deviceOs: "android",
        deviceAgeDays: 0,
        failedPins1h: 4,
        velocity: { payerTxnCount1h: 3, deviceTxnCount1h: 3, merchantTxnCount1h: 2 },
        ...overrides,
      },
    },
    headers: origin ? { origin } : undefined,
    timeout: 180_000,
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const payload = (await response.json()) as { json: Omit<ScoredPayment, "subjectId"> };
  expect(payload.json.decision).not.toBe("approve");
  expect(payload.json.queueId).not.toBeNull();
  return { ...payload.json, subjectId };
}

export async function selectQueueItemByTxn(page: Page, txnId: string): Promise<void> {
  const item = analystQueueCard(page).getByRole("button", {
    name: new RegExp(escapeRegExp(txnId)),
  });
  await item.click();
  await expect(caseReviewCard(page).getByText(txnId, { exact: true }).first()).toBeVisible();
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Read a metrics tile by its exact label within the metrics card. */
export async function metricValue(page: Page, label: string): Promise<string> {
  const card = metricsCard(page);
  const term = card
    .locator("dt")
    .filter({ hasText: new RegExp(`^${escapeRegExp(label)}$`) })
    .first();
  return (await term.locator("xpath=following-sibling::dd[1]").innerText()).trim();
}

export async function openMetricsTab(page: Page): Promise<void> {
  await openFraudTab(page, "Metrics");
  await expect(
    metricsCard(page).getByRole("heading", { name: "Assessments", level: 3 }),
  ).toBeVisible();
}
