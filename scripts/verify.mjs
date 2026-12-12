#!/usr/bin/env node
// The local gate: the checks CI runs, scoped to what you changed and run side by side.
//
//   node scripts/verify.mjs                  checks for the side(s) you touched (backend and/or frontend)
//   node scripts/verify.mjs --quick          format, build, lint, architecture + unit tests (no integration, no frontend build)
//   node scripts/verify.mjs --e2e            plus the Playwright layout/a11y suite at two viewports (phone + desktop)
//   node scripts/verify.mjs --all-viewports  e2e at every viewport, like CI (implies --e2e)
//   node scripts/verify.mjs --all            ignore what changed and check both sides
//
// "What changed" = files that differ from origin/main (commits not on main yet + uncommitted + untracked).
// Backend and frontend run in parallel; a step's output is only printed when it fails. CI on the PR still runs
// everything, at every viewport. Integration tests need Docker; without it they skip locally (CI fails instead).
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "frontend", "bloom");
const args = new Set(process.argv.slice(2));
const quick = args.has("--quick");
const allViewports = args.has("--all-viewports");
const e2e = args.has("--e2e") || allViewports;
const everything = args.has("--all");

// ── What changed ─────────────────────────────────────────────────────────────

function git(cmd) {
    const r = spawnSync(`git ${cmd}`, { cwd: root, shell: true, encoding: "utf8" });
    return r.status === 0 ? r.stdout.split("\n").map(s => s.trim()).filter(Boolean) : null;
}

function changedFiles() {
    const base = git("merge-base HEAD origin/main")?.[0];
    if (!base) return null; // no origin/main: check everything
    const diff = git(`diff --name-only ${base}`) ?? [];
    const untracked = git("ls-files --others --exclude-standard") ?? [];
    return [...new Set([...diff, ...untracked])];
}

const changed = everything ? null : changedFiles();
const isBackend = f => /^(src|tests)\//.test(f) || /\.(slnx|sln|props|targets)$/.test(f) || f === ".editorconfig" || f === "global.json";
const isFrontend = f => f.startsWith("frontend/bloom/");
const backend = changed === null || changed.some(isBackend);
const frontend = changed === null || changed.some(isFrontend);
// The OpenAPI contract and the generated types depend on both sides.
const apiTouched = changed === null || changed.some(f => /^src\/Bloom\.(Application|Infrastructure)\//.test(f) || f === "frontend/bloom/openapi.json");

if (changed !== null && !backend && !frontend) {
    console.log("Nothing changed in the backend or frontend since origin/main. Use --all to check everything anyway.");
    process.exit(0);
}

// The build already enforces code style (EnforceCodeStyleInBuild + warnings as errors), so locally only whitespace is
// left to check: `format whitespace --folder` needs no MSBuild, so it's quick and safe next to the build. Only the
// changed C# files (deleted ones skipped) while the command line stays short: Windows caps it at 8191 characters, so
// past that check the whole folder. CI still runs the full `dotnet format --verify-no-changes`.
const changedCs = changed?.filter(f => f.endsWith(".cs") && !f.includes("/Migrations/") && existsSync(join(root, f))) ?? null;
const includeArgs = changedCs?.map(f => `"${f}"`).join(" ") ?? "";
const formatCmd = changedCs && includeArgs.length <= 7000
    ? (changedCs.length ? `dotnet format whitespace --folder --verify-no-changes --include ${includeArgs}` : "node -e 0")
    : "dotnet format whitespace --folder --verify-no-changes";

// ── Steps ────────────────────────────────────────────────────────────────────
// A lane runs its groups in order; the steps inside a group run in parallel. A failure stops its own lane only.

/** @typedef {{ name: string, cwd: string, cmd: string }} Step */
/** @type {Step[][]} */
const backendLane = !backend ? [] : [
    [
        { name: "backend: format", cwd: root, cmd: formatCmd },
        // Built once here; the test projects run with --no-build instead of each building the solution again.
        { name: "backend: build (warnings are errors)", cwd: root, cmd: "dotnet build BloomWorkoutTracker.slnx -v q -clp:NoSummary" },
    ],
    [
        { name: "backend: architecture tests", cwd: root, cmd: "dotnet test tests/ArchitectureTests --no-build" },
        { name: "backend: unit tests", cwd: root, cmd: "dotnet test tests/UnitTests --no-build" },
        ...(quick ? [] : [{ name: "backend: integration tests (Postgres, OpenAPI contract)", cwd: root, cmd: "dotnet test tests/IntegrationTests --no-build" }]),
    ],
];

/** @type {Step[][]} */
const frontendLane = !frontend && !apiTouched ? [] : [[
    ...(frontend ? [
        { name: "frontend: lint", cwd: web, cmd: "npm run lint" },
        { name: "frontend: unit tests", cwd: web, cmd: "npm test" },
        { name: "frontend: dead code (knip, vs baseline)", cwd: web, cmd: "npm run knip" },
    ] : []),
    ...(!quick && apiTouched ? [{
        name: "frontend: generated API types are current", cwd: web,
        cmd: "npm run api:types && git diff --exit-code -- openapi.json src/assets/js/data/api.gen.ts src/assets/js/data/api.contract.ts",
    }] : []),
    ...(!quick && frontend ? [{ name: "frontend: type-check + build", cwd: web, cmd: "npm run build" }] : []),
]];

// ── Runner ───────────────────────────────────────────────────────────────────

function run(step) {
    const t = Date.now();
    return new Promise(resolve => {
        const child = spawn(step.cmd, { cwd: step.cwd, shell: true });
        let output = "";
        child.stdout.on("data", d => { output += d; });
        child.stderr.on("data", d => { output += d; });
        child.on("close", code => {
            const secs = ((Date.now() - t) / 1000).toFixed(0);
            if (code === 0) {
                console.log(`✔ ${step.name} (${secs}s)`);
            } else {
                console.error(`\n✖ ${step.name} failed (exit ${code}, ${secs}s)\n  $ ${step.cmd}\n${output.trimEnd().split("\n").slice(-80).join("\n")}\n`);
            }
            resolve(code === 0);
        });
    });
}

async function runLane(lane) {
    for (const group of lane) {
        const results = await Promise.all(group.map(run));
        if (results.includes(false)) return false;
    }
    return true;
}

const started = Date.now();
const scope = changed === null ? "everything" : [backend && "backend", frontend && "frontend"].filter(Boolean).join(" + ");
console.log(`verify: ${scope}${quick ? " (quick)" : ""}${changed ? ` — ${changed.length} file(s) changed since origin/main` : ""}\n`);

const [backendOk, frontendOk] = await Promise.all([runLane(backendLane), runLane(frontendLane)]);
let ok = backendOk && frontendOk;

if (ok && e2e) {
    const projects = allViewports || process.env.CI ? "" : " -- --project=phone --project=desktop";
    ok = await run({ name: `frontend: e2e layout + accessibility (${projects ? "phone + desktop" : "all viewports"})`, cwd: web, cmd: `npm run e2e${projects}` });
}

const secs = ((Date.now() - started) / 1000).toFixed(0);
if (!ok) {
    console.error(`✖ verify failed after ${secs}s. Fix it, then rerun just the failing step (command above) rather than all of verify.`);
    process.exit(1);
}
console.log(`\n✔ all checks passed in ${secs}s${e2e ? "" : " (e2e not run; add --e2e for UI changes)"}`);
