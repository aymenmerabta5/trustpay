import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "../index";

export interface SeedContext {
  db: typeof db;
  now: () => Date;
}

type SeedModule = Record<string, unknown>;

function isSeedFunction(value: unknown): value is (ctx: SeedContext) => Promise<unknown> {
  return typeof value === "function";
}

/**
 * Seed framework: every `./*.ts` module in this directory (except this
 * file) exporting `seed*(ctx)` or a default seed function is run in
 * filename order. `base.ts` seeds the Wave-0 personas and wallets.
 * Run: `bun run seed:trustpay` (requires a migrated local database).
 */
export async function runSeed(): Promise<void> {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const selfName = path.basename(fileURLToPath(import.meta.url));
  const files = (await readdir(dir))
    .filter((file) => file.endsWith(".ts") && file !== selfName && !file.endsWith(".test.ts"))
    .sort();
  const ctx: SeedContext = { db, now: () => new Date() };
  for (const file of files) {
    const mod = (await import(path.join(dir, file))) as SeedModule;
    const candidates = [
      ...Object.entries(mod)
        .filter(([name]) => name.startsWith("seed"))
        .map(([, value]) => value),
      mod["default"],
    ].filter(isSeedFunction);
    for (const seed of candidates) {
      await seed(ctx);
      console.log(`[seed] ${file} done`);
    }
  }
  console.log("[seed] trustpay seed complete");
}

if (import.meta.main) {
  runSeed()
    .then(async () => {
      const { pool } = await import("../index");
      await pool.end();
    })
    .catch(async (error: unknown) => {
      console.error("[seed] failed:", error instanceof Error ? error.message : String(error));
      console.error(
        "[seed] hint: ensure the database is migrated (bun run db:migrate) " +
          "and DATABASE_URL in .env.local points at the local dev database.",
      );
      try {
        const { pool } = await import("../index");
        await pool.end();
      } catch {
        // pool may not exist if config loading failed; exit code still signals failure.
      }
      process.exit(1);
    });
}
