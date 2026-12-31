import { expect, test, type Page } from "@playwright/test";
import { checkPage, pickDate } from "./helpers.ts";

const signUp = async (page: Page, email: string, password = "long enough") => {
    await page.getByRole("textbox", { name: "Email" }).fill(email);
    await page.getByRole("textbox", { name: "Password" }).fill(password);
    await page.getByRole("button", { name: "Continue" }).click();
};
const next = (page: Page) => page.getByRole("button", { name: "Continue" }).click();
const heading = (page: Page, name: string) => expect(page.getByRole("heading", { name })).toBeVisible();

test.describe("signing up", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("/signup (what's wrong shows at the field)", async ({ page }, info) => {
        await page.route(url => url.pathname.endsWith("/api/users/register"), route => {
            const headers = {
                "access-control-allow-origin": route.request().headers().origin ?? "*", "access-control-allow-credentials": "true",
                "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST",
            };
            return route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers }) : route.fulfill({ status: 409, headers, json: { detail: "taken" } });
        });
        await checkPage(page, "/signup", info, async p => {
            await signUp(p, "nope", "short");
            await expect(p.getByText("Enter your email address")).toBeVisible();
            await expect(p.getByText("Use at least 8 characters")).toBeVisible();
        });
        // Typing takes the message away.
        await signUp(page, "someone@bloom.test");
        await expect(page.getByText("Use at least 8 characters")).toHaveCount(0);
        await expect(page.getByText("This email already has an account")).toBeVisible();
    });

    test("/signup (closed by whoever runs this Bloom)", async ({ page }, info) => {
        await page.route(url => url.pathname.endsWith("/api/users/register"), route => route.fulfill({
            headers: { "access-control-allow-origin": route.request().headers().origin ?? "*", "access-control-allow-credentials": "true" },
            json: { open: false },
        }));
        await checkPage(page, "/signup", info, async p => {
            await heading(p, "Sign-up is closed");
            await expect(p.getByRole("textbox")).toHaveCount(0);
        });
        await page.getByRole("link", { name: "Log in" }).click();
        await heading(page, "Log in");
        await expect(page.getByRole("link", { name: "Sign up" })).toHaveCount(0);
        await page.goto("/");
        await expect(page.getByRole("link", { name: "Log In" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Sign Up" })).toHaveCount(0);
    });

    // A real account, so only at two widths: the server allows ten sign-ins a minute from one address.
    test("a new account answers the questions and lands on the dashboard", async ({ page }, info) => {
        test.skip(!["phone", "desktop"].includes(info.project.name), "one phone and one desktop are enough");
        test.slow();
        await page.goto("/signup");
        await signUp(page, `new-${info.project.name}-${Date.now()}@bloom.test`);

        await heading(page, "What do you want to track?");
        await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
        await page.getByRole("button", { name: "Strength" }).click();
        await page.getByRole("button", { name: "Food" }).click();
        await next(page);

        await heading(page, "How often do you want to train?");
        await page.getByRole("button", { name: "Back" }).click();
        await expect(page.getByRole("button", { name: "Strength" })).toHaveAttribute("aria-pressed", "true");
        await next(page);
        await page.getByRole("radio", { name: "4" }).click();
        await next(page);

        // Cardio wasn't picked, so Strava isn't offered.
        await heading(page, "Bring in your data");
        await expect(page.getByRole("button", { name: "Import" })).toBeVisible();
        await expect(page.getByText("Strava")).toHaveCount(0);
        // The way back hangs outside: the bar is as wide as the list under it.
        const bar = await page.getByRole("progressbar").boundingBox(), rows = await page.locator(".welcome-apps").boundingBox();
        expect(Math.abs(bar!.width - rows!.width)).toBeLessThan(1);
        // On a phone the button is at the bottom of the screen, elsewhere as wide as its word.
        const done = await page.getByRole("button", { name: "Done" }).boundingBox();
        if (info.project.name === "phone") expect(done!.y + done!.height).toBeGreaterThan(page.viewportSize()!.height - 32);
        else expect(done!.width).toBeLessThan(rows!.width / 2);
        await page.getByRole("button", { name: "Done" }).click();

        await checkPage(page, "/dashboard", info, async p => {
            await expect(p.getByText("Training this week")).toBeVisible();
            await expect(p.getByRole("heading", { name: "Recent workouts" })).toHaveCount(0);
        });

        // What wasn't asked at the start is asked where it's needed.
        await checkPage(page, "/insights/expenditure", info, async p => {
            await heading(p, "A few details first");
            await p.getByRole("button", { name: "Save" }).click();
            await expect(p.getByText("Enter your weight")).toBeVisible();
        });
        await page.getByRole("textbox", { name: "Weight" }).fill("78,5");
        await page.getByRole("textbox", { name: "Height" }).fill("181");
        const birth = page.getByLabel("Date of birth");
        if (await birth.evaluate(el => el.tagName === "INPUT")) await pickDate(page, birth, "1994-05-04");
        else {
            // A date of birth opens on the years.
            await birth.click();
            for (const name of ["1994", "May"]) await page.getByRole("button", { name, exact: true }).click();
            await page.locator('[data-date="1994-05-04"]').click();
        }
        await page.getByRole("button", { name: "Save" }).click();
        await expect(page.getByText("Current estimate")).toBeVisible();
    });
});
