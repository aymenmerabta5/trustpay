import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

/**
 * E2E harness helpers for the Tier 2 agent path.
 *
 * The browser is the system under test; these helpers play the two external
 * actors a real deployment has: the Eve harness (signed tool calls through the
 * internal gateway) and the job worker (execution of an approved action).
 * Nothing here bypasses the product's own transports.
 *
 * Paths are resolved from the web app root, which is the Playwright working
 * directory (the config and the auth storage state are relative to it too).
 */

const WEB_ROOT = process.cwd();
const REPO_ROOT = path.resolve(WEB_ROOT, "../..");
export const ROOT_ENV = path.join(REPO_ROOT, ".env.local");
export const RISK_TOOL_PATH = "/api/internal/risk/agent/tool";

let envLoaded = false;

/** Load the repository environment once, in the test process. */
export function loadRootEnv(): void {
  if (envLoaded) return;
  envLoaded = true;
  if (process.env.HARNESS_INTERNAL_AUTH_SECRET) return;
  process.loadEnvFile(ROOT_ENV);
}

export interface SeededTier2Run {
  runId: string;
  harnessSessionId: string;
  queueId: string;
}

/** Insert one running Tier 2 run bound to `queueId` and return its session. */
export function seedTier2Run(queueId: string): SeededTier2Run {
  const output = execFileSync(
    "bun",
    ["--env-file", ROOT_ENV, "e2e/fixtures/seed-tier2-run.ts", queueId],
    { cwd: WEB_ROOT, encoding: "utf8", timeout: 120_000 },
  );
  const line = output.trim().split(/\r?\n/).filter(Boolean).at(-1);
  if (!line) throw new Error("The Tier 2 fixture printed no run");
  return JSON.parse(line) as SeededTier2Run;
}

export interface RiskToolEnvelope {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: { code: string; message: string };
}

export interface RiskToolCall {
  harnessSessionId: string;
  callId: string;
  tool: string;
  input?: Record<string, unknown>;
}

/**
 * One signed harness tool call. The signature is HMAC-SHA256 over
 * `${timestamp}\nPOST\n${path}\n${body}` with the shared server-only secret,
 * exactly as the real harness signs it.
 */
export async function callRiskTool(
  page: Page,
  call: RiskToolCall,
): Promise<{ status: number; envelope: RiskToolEnvelope }> {
  loadRootEnv();
  const secret = process.env.HARNESS_INTERNAL_AUTH_SECRET;
  if (!secret) throw new Error("HARNESS_INTERNAL_AUTH_SECRET is not configured");
  const timestamp = String(Date.now());
  const body = JSON.stringify(call);
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}\nPOST\n${RISK_TOOL_PATH}\n${body}`)
    .digest("base64url");
  const response = await page.context().request.post(RISK_TOOL_PATH, {
    data: body,
    headers: {
      "content-type": "application/json",
      "x-trustpay-harness-timestamp": timestamp,
      "x-trustpay-harness-signature": signature,
    },
    timeout: 120_000,
  });
  const envelope = (await response.json()) as RiskToolEnvelope;
  return { status: response.status(), envelope };
}

/**
 * Start the documented jobs supervisor (worker + scheduler) so an approved
 * action is executed by the real executor job. Returns the child process.
 */
export function startJobsSupervisor(): ChildProcess {
  return spawn("bun", ["run", "jobs:start"], {
    cwd: REPO_ROOT,
    stdio: "ignore",
    env: {
      ...process.env,
      JOB_WORKER_POLL_MS: "500",
      JOB_SCHEDULER_TICK_MS: "1000",
    },
  });
}

/** Kill the whole supervisor tree (the Windows launcher spawns children). */
export function stopJobsSupervisor(child: ChildProcess | null): void {
  if (!child?.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  child.kill("SIGTERM");
}

/** Whether one approval is listed under an explicit status filter. */
export async function approvalInStatus(
  rpc: (method: string, input?: Record<string, unknown>) => Promise<unknown>,
  actionId: string,
  status: string,
): Promise<boolean> {
  const result = (await rpc("listApprovals", { status, limit: 50 })) as {
    items: { id: string }[];
  };
  return result.items.some((item) => item.id === actionId);
}

/** Poll the approvals transport until the action is listed under `status`. */
export async function waitForApprovalStatus(
  rpc: (method: string, input?: Record<string, unknown>) => Promise<unknown>,
  actionId: string,
  status: string,
  timeout: number,
): Promise<void> {
  await expect
    .poll(async () => approvalInStatus(rpc, actionId, status), {
      timeout,
      intervals: [500, 1_000, 2_000, 5_000],
    })
    .toBe(true);
}
