import { request } from "@playwright/test";
import { API_URL } from "../playwright.config.ts";
import { seedUser } from "./seedUser.ts";

/** Log in once through the API and share the auth cookie with every test (no UI login, no rate limit). */
export default async function globalSetup() {
    const api = await request.newContext({ baseURL: `${API_URL}/api/` });
    const res = await api.post("users/login", { data: seedUser });
    if (!res.ok()) throw new Error(`E2E login failed: ${res.status()} ${await res.text()}`);
    await api.storageState({ path: "e2e/.auth/user.json" });
    await api.dispose();
}
