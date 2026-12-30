import { request, type APIRequestContext } from "@playwright/test";
import { API_URL } from "../playwright.config.ts";
import { DEFAULT_PREFERENCES } from "../src/features/settings/defaults.ts";
import { allOffUser, seedUser } from "./seedUser.ts";

/**
 * Log in once through the API and share the auth cookie with every test (no UI login, no rate limit).
 * Two users: the seeded one with real history and default settings, and one with every feature turned
 * off, so the "*-all-off" projects prove no page breaks when modules are off (AGENTS.md, feature toggles).
 */
export default async function globalSetup() {
    const api = await request.newContext({ baseURL: `${API_URL}/api/` });
    await login(api, seedUser);
    await seedHealthData(api);
    await api.storageState({ path: "e2e/.auth/user.json" });
    await api.dispose();

    const off = await request.newContext({ baseURL: `${API_URL}/api/` });
    if (!(await off.post("users/login", { data: allOffUser })).ok()) {
        const res = await off.post("users/register", {
            data: allOffUser,
        });
        if (!res.ok()) throw new Error(`E2E register (all-off user) failed: ${res.status()} ${await res.text()}`);
        const details = await off.put("users/me", {
            data: { email: allOffUser.email, username: "e2e-all-off", firstName: "All", lastName: "Off",
                weight: 70, height: 175, activeDays: 3, birthDate: "1995-01-01" },
        });
        if (!details.ok()) throw new Error(`E2E details (all-off user) failed: ${details.status()} ${await details.text()}`);
    }
    const res = await off.patch("users/me/preferences", { data: everythingOff() });
    if (!res.ok()) throw new Error(`E2E turning everything off failed: ${res.status()} ${await res.text()}`);
    await off.storageState({ path: "e2e/.auth/all-off.json" });
    await off.dispose();
}

/**
 * 60 days of steps, sleep and heart metrics up to today, so the Health tab in Insights has charts with a 7-day
 * average and a baseline band. Same external ids every run, so re-running updates instead of piling up.
 */
async function seedHealthData(api: APIRequestContext) {
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const days = Array.from({ length: 60 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - 59 + i);
        return { i, date: iso(d), wake: d };
    });
    const wave = (i: number, amp: number) => Math.round(Math.sin(i / 3) * amp);
    const posts: [string, unknown[]][] = [
        ["ingest/daily-activity", days.map(({ i, date }) => ({ source: "Garmin", externalId: `e2e-${date}`, date, steps: 8500 + wave(i, 2500) + (i % 7) * 150, activeKcal: 420 + wave(i, 80) }))],
        ["ingest/heart", days.map(({ i, date }) => ({ source: "Garmin", externalId: `e2e-${date}`, date, restingHr: 52 + wave(i, 3), hrvRmssdMs: 62 + wave(i, 8) }))],
        ["ingest/sleep", days.map(({ i, date, wake }) => {
            const end = new Date(wake.getFullYear(), wake.getMonth(), wake.getDate(), 7, 0);
            const start = new Date(end.getTime() - (8 * 60 + wave(i, 40)) * 60_000);
            return { source: "Oura", externalId: `e2e-${date}`, start: start.toISOString(), end: end.toISOString(),
                deepMin: 80 + wave(i, 15), remMin: 95 + wave(i, 15), lightMin: 250 + wave(i, 20), awakeMin: 25 };
        })],
    ];
    for (const [path, data] of posts) {
        const res = await api.post(path, { data });
        if (!res.ok()) throw new Error(`E2E seeding ${path} failed: ${res.status()} ${await res.text()}`);
    }
}

async function login(api: APIRequestContext, user: { email: string; password: string }) {
    const res = await api.post("users/login", { data: user });
    if (!res.ok()) throw new Error(`E2E login failed: ${res.status()} ${await res.text()}`);
}

/**
 * Every setting at its "least Bloom" value, derived from the defaults so a new setting is covered automatically:
 * switches off, prompts never, and the one inverted switch (hide sensitive numbers) on.
 */
function everythingOff() {
    const inverted = new Set(["hideSensitiveNumbers"]);
    return Object.fromEntries(Object.entries(DEFAULT_PREFERENCES).map(([group, values]) => [group,
        Object.fromEntries(Object.entries(values)
            .filter(([, v]) => typeof v === "boolean" || (group === "prompts" && typeof v === "string"))
            .map(([key, v]) => [key, typeof v === "string" ? "Never" : inverted.has(key)])),
    ]));
}
