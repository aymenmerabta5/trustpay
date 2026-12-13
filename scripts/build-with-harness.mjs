import { spawnSync } from "node:child_process";

const EXPECTED_BUN_VERSION = "1.4.5";
const MODE = "monorepo";
const FRAMEWORK = "nextjs";
const HARNESS_PACKAGE_NAME = "trustpay-harness";

if (typeof Bun === "undefined" || Bun.version !== EXPECTED_BUN_VERSION) {
  throw new Error(
    "The Agent-aware build requires Bun " +
      EXPECTED_BUN_VERSION +
      "; received " +
      (typeof Bun === "undefined" ? "a non-Bun runtime" : Bun.version),
  );
}

function run(args, extraEnv = {}) {
  const result = spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    env: { ...process.env, ...extraEnv },
    shell: false,
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error("Command failed with exit code " + String(result.status ?? 1));
}

const isVercel = Boolean(process.env.VERCEL);
if (MODE === "monorepo") {
  // Outside Vercel, withEve starts the previously built .output server, so
  // finish Agent before Next begins its production build. On Vercel, withEve
  // owns the generated service build and a standalone Agent build is redundant.
  if (!isVercel || FRAMEWORK === "tanstack-start") {
    run(["x", "--no-install", "turbo", "run", "build", "--filter=" + HARNESS_PACKAGE_NAME]);
  }
  run(["x", "--no-install", "turbo", "run", "build", "--filter=!" + HARNESS_PACKAGE_NAME]);
} else {
  if (FRAMEWORK === "tanstack-start") {
    run(["run", "harness:build"]);
  } else if (!isVercel) {
    run(["run", "harness:build"]);
  }
  run(["run", "build:web"]);
}
