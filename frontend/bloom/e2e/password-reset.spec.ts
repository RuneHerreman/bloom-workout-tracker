import { expect, test, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";

// Resetting a forgotten password (#155). The server is stubbed: the real limits would count every project's tries together.
test.describe("password reset", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    const stub = (page: Page, path: string, status: number, json?: unknown, method = "POST") =>
        page.route(url => url.pathname.endsWith(`/users/${path}`), route => {
            // The API is on another port, so the browser wants CORS headers.
            const headers = {
                "access-control-allow-origin": route.request().headers().origin ?? "*", "access-control-allow-credentials": "true",
                "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET,POST",
            };
            if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
            if (route.request().method() !== method) return route.fallback();
            return route.fulfill({ status, headers, contentType: "application/json", body: json === undefined ? "" : JSON.stringify(json) });
        });

    test("/login (leads to the reset page)", async ({ page }) => {
        await stub(page, "password-reset", 200, { byEmail: true }, "GET");
        await page.goto("/login");
        await page.getByRole("link", { name: "Forgot password?" }).click();
        await expect(page).toHaveURL(/\/forgot-password$/);
        await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
    });

    test("/forgot-password (email sent)", async ({ page }, info) => {
        await stub(page, "password-reset", 200, { byEmail: true }, "GET");
        await stub(page, "password-reset", 202);
        await checkPage(page, "/forgot-password", info, async p => {
            await p.getByRole("textbox", { name: "Email" }).fill("someone@example.com");
            await p.keyboard.press("Enter");
            await expect(p.getByRole("heading", { name: "Check your email" })).toBeVisible();
        });
    });

    test("/forgot-password (no email on this Bloom)", async ({ page }, info) => {
        await stub(page, "password-reset", 200, { byEmail: false }, "GET");
        await checkPage(page, "/forgot-password", info, async p => {
            await expect(p.getByText("Ask whoever runs it")).toBeVisible();
            await p.getByText("Do you run it yourself?").click();
            await expect(p.getByText("docker compose exec")).toBeVisible();
        });
    });

    test("/forgot-password (too many requests)", async ({ page }, info) => {
        await stub(page, "password-reset", 200, { byEmail: true }, "GET");
        await stub(page, "password-reset", 429, { detail: "Too many attempts. Try again in 15 minutes." });
        await checkPage(page, "/forgot-password", info, async p => {
            await p.getByRole("textbox", { name: "Email" }).fill("someone@example.com");
            await p.getByRole("button", { name: "Send reset link" }).click();
            await expect(p.getByRole("alert")).toHaveText("Too many attempts. Try again in 15 minutes.");
        });
    });

    test("/reset-password (a new password)", async ({ page }, info) => {
        await stub(page, "password-reset/check", 200, { usable: true });
        await stub(page, "password-reset/complete", 204);
        await checkPage(page, "/reset-password", info);
        await page.goto("/reset-password#some-secret");
        await page.getByLabel("New password", { exact: true }).fill("long enough");
        await page.getByLabel("Repeat password", { exact: true }).fill("different");
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert")).toHaveText("Passwords do not match");
        await page.getByLabel("Repeat password", { exact: true }).fill("long enough");
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/\/login$/);
        await expect(page.getByRole("status")).toContainText("Your password is changed");
    });

    test("/reset-password (a link that doesn't work)", async ({ page }) => {
        await stub(page, "password-reset/check", 200, { usable: false });
        await page.goto("/reset-password#old-secret");
        await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Get a new link" })).toHaveAttribute("href", "/forgot-password");
    });

    test("/login (too many attempts)", async ({ page }) => {
        await stub(page, "login", 429, { detail: "Too many attempts. Try again in a minute." });
        await page.goto("/login");
        await page.getByRole("textbox", { name: "Email" }).fill("someone@example.com");
        await page.getByLabel("Password", { exact: true }).fill("wrong");
        await page.getByRole("button", { name: "Log In" }).click();
        await expect(page.getByRole("alert")).toHaveText("Too many attempts. Try again in a minute.");
    });
});
