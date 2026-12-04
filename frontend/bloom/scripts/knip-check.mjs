// Dead-code check with a baseline: fails only on knip findings that are not in knip-baseline.json.
//   npm run knip            check (CI, pre-push)
//   npm run knip:baseline   accept the current findings (after removing dead code, to shrink the list)
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const BASELINE = "knip-baseline.json";

let raw;
try {
    raw = execFileSync("npx", ["knip", "--no-progress", "--no-exit-code", "--reporter", "json"],
        { encoding: "utf8", shell: process.platform === "win32", maxBuffer: 32 * 1024 * 1024 });
} catch (e) {
    console.error(e.stdout || e.message);
    process.exit(2);
}

// One stable line per finding: "<kind> <file> <name>". Line numbers are left out so unrelated edits
// above a known finding don't make it look new.
const findings = new Set();
for (const issue of JSON.parse(raw).issues) {
    for (const [kind, items] of Object.entries(issue)) {
        if (!Array.isArray(items)) continue;
        for (const item of items) {
            const name = typeof item === "string" ? item : item?.name ?? "";
            findings.add(kind === "files" ? `files ${issue.file}` : `${kind} ${issue.file} ${name}`);
        }
    }
}
const current = [...findings].sort();

if (process.argv.includes("--update")) {
    writeFileSync(BASELINE, JSON.stringify(current, null, 2) + "\n");
    console.log(`knip: baseline updated (${current.length} known findings).`);
    process.exit(0);
}

const known = new Set(existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, "utf8")) : []);
const added = current.filter(f => !known.has(f));
const fixed = [...known].filter(f => !findings.has(f));

if (fixed.length) {
    console.log(`knip: ${fixed.length} baseline finding(s) are gone, nice. Run \`npm run knip:baseline\` to shrink the list:`);
    for (const f of fixed) console.log(`  - ${f}`);
}
if (added.length) {
    console.error(`knip: ${added.length} new unused file(s)/export(s)/dependenc(ies). Remove them, or use them:`);
    for (const f of added) console.error(`  + ${f}`);
    console.error("Details: npx knip");
    process.exit(1);
}
console.log(`knip: no new findings (${current.length} known in ${BASELINE}).`);
