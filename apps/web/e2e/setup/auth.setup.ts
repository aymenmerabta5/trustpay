import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, test as setup } from "@playwright/test";
import { ADMIN_CREDENTIALS } from "../support/fraud-console";

const authFile = "e2e/.auth/admin.json";
const webOrigin = new URL(process.env.E2E_WEB_URL ?? "http://localhost:3000").origin;

/**
 * Sign in once through the real auth endpoint and reuse the cookie jar for the
 * web, mobile-web and demo projects. Then warm the risk RPC graph so specs do
 * not pay Next's first-compile cost.
 */
setup("sign in as the seeded administrator", async ({ page }) => {
  const response = await page.context().request.post("/api/auth/sign-in/email", {
    data: ADMIN_CREDENTIALS,
    headers: { origin: webOrigin },
    timeout: 180_000,
  });
  expect(response.ok(), await response.text()).toBeTruthy();

  const ready = page.waitForResponse(
    (rpc) => rpc.url().includes("/payments/risk/getFraudMetrics") && rpc.ok(),
    { timeout: 300_000 },
  );
  await page.goto("/admin/fraud", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Fraud review queue", level: 1 })).toBeVisible({
    timeout: 240_000,
  });
  await ready;

  await mkdir(dirname(authFile), { recursive: true });
  await page.context().storageState({ path: authFile });
});
