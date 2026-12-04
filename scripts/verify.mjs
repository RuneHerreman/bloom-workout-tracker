#!/usr/bin/env node
// The definition of done in one command: the same gates CI runs, in order, stopping at the first failure.
//
//   node scripts/verify.mjs           everything except the e2e suite
//   node scripts/verify.mjs --quick   formatting, lint, architecture + unit tests (about a minute)
//   node scripts/verify.mjs --e2e     everything, plus the Playwright layout/a11y suite (needs `npm run e2e:db`)
//
// Integration tests need Docker; without it they skip locally (CI fails instead of skipping).
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "frontend", "bloom");
const args = new Set(process.argv.slice(2));
const quick = args.has("--quick");
const e2e = args.has("--e2e");

/** @type {[name: string, cwd: string, cmd: string, enabled?: boolean][]} */
const steps = [
    ["backend: format", root, "dotnet format BloomWorkoutTracker.slnx --verify-no-changes"],
    ["backend: build (warnings are errors)", root, "dotnet build BloomWorkoutTracker.slnx -v q -clp:NoSummary", !quick],
    ["backend: architecture tests", root, "dotnet test tests/ArchitectureTests"],
    ["backend: unit tests", root, "dotnet test tests/UnitTests"],
    ["backend: integration tests (Postgres, OpenAPI contract)", root, "dotnet test tests/IntegrationTests", !quick],
    ["frontend: lint", web, "npm run lint"],
    ["frontend: unit tests", web, "npm test"],
    ["frontend: dead code (knip, vs baseline)", web, "npm run knip"],
    ["frontend: generated API types are current", web,
        "npm run api:types && git diff --exit-code -- openapi.json src/assets/js/data/api.gen.ts src/assets/js/data/apiTypes.contract.ts", !quick],
    ["frontend: type-check + build", web, "npm run build", !quick],
    ["frontend: e2e layout + accessibility", web, "npm run e2e", e2e],
];

const started = Date.now();
for (const [name, cwd, cmd, enabled = true] of steps) {
    if (!enabled) continue;
    console.log(`\n▶ ${name}\n  $ ${cmd}`);
    const t = Date.now();
    const { status } = spawnSync(cmd, { cwd, shell: true, stdio: "inherit" });
    if (status !== 0) {
        console.error(`\n✖ ${name} failed (exit ${status}). Fix it and run verify again.`);
        process.exit(status ?? 1);
    }
    console.log(`✔ ${name} (${((Date.now() - t) / 1000).toFixed(0)}s)`);
}
console.log(`\n✔ all checks passed in ${((Date.now() - started) / 1000).toFixed(0)}s${e2e ? "" : " (e2e not run; add --e2e for UI changes)"}`);
