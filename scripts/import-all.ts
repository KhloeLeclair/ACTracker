/** Build the SQL seed via the single-process pipeline in build-data.ts.
 *  Calls `build-data --sql` so JSON bundles and seed.sql stay in sync
 *  from one source of truth.
 *
 *  Usage:  pnpm db:seed   (alias for this file)
 *  Follow with: pnpm db:seed:apply. */

import { execSync } from "node:child_process";

execSync("npx tsx scripts/build-data.ts --sql", {
	stdio: "inherit",
	cwd: process.cwd(),
});

console.log("\nRun: pnpm db:seed:apply");
