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
    await api.storageState({ path: "e2e/.auth/user.json" });
    await api.dispose();

    const off = await request.newContext({ baseURL: `${API_URL}/api/` });
    if (!(await off.post("users/login", { data: allOffUser })).ok()) {
        const res = await off.post("users/register", {
            data: { ...allOffUser, username: "e2e-all-off", firstName: "All", lastName: "Off",
                weight: 70, height: 175, activeDays: 3, birthDate: "1995-01-01" },
        });
        if (!res.ok()) throw new Error(`E2E register (all-off user) failed: ${res.status()} ${await res.text()}`);
    }
    const res = await off.patch("users/me/preferences", { data: everythingOff() });
    if (!res.ok()) throw new Error(`E2E turning everything off failed: ${res.status()} ${await res.text()}`);
    await off.storageState({ path: "e2e/.auth/all-off.json" });
    await off.dispose();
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
            .filter(([, v]) => typeof v === "boolean" || typeof v === "string")
            .map(([key, v]) => [key, typeof v === "string" ? "Never" : inverted.has(key)])),
    ]));
}
