import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { settle } from "./layout.ts";

// Heart-rate zones in the profile (#51). The zones endpoint is mocked, so the suite never writes to the database.
test.describe("heart-rate zones settings", () => {
    const allOff = (info: TestInfo) => info.project.name.endsWith("-all-off");
    const mock = async (page: Page) => {
        const saved: unknown[] = [];
        await page.route(url => url.pathname.endsWith("/users/me/heart-rate-zones"), async route => {
            const request = route.request();
            if (request.method() === "PUT") {
                const body = request.postDataJSON();
                saved.push(body);
                return route.fulfill({ json: { zones: { ...body, upperBounds: body.upperBounds ?? [114, 133, 152, 171] } } });
            }
            return route.fulfill({ json: {
                zones: null,   // automatic until the user saves something
                automatic: { maxHr: 178, maxHrSource: "Activities", maxHrOn: "2026-11-02", restingHr: 52, upperBounds: [128, 140, 153, 165] },
            } });
        });
        return saved;
    };

    test("/profile/zones (automatic, then max heart rate saved with calculated bounds)", async ({ page }, info) => {
        test.skip(allOff(info), "the section is hidden with the module off");
        const saved = await mock(page);
        await checkPage(page, "/profile/body#zones", info, async p => {
            await expect(p.getByText(/^Reached /)).toBeVisible();
            await expect(p.getByTestId("zone-range-1")).toContainText("≤ 128");

            await p.getByRole("radio", { name: "Max HR" }).click();
            const max = p.getByRole("textbox", { name: "Max heart rate" });
            await expect(max).toHaveValue("178");   // the highest heart rate in the user's activities
            await expect(p.getByLabel("Zone 1 upper bound in bpm")).toHaveValue("107");

            await max.fill("190");
            await expect(p.getByLabel("Zone 1 upper bound in bpm")).toHaveValue("114");
            await expect(p.getByLabel("Zone 2 upper bound in bpm")).toHaveValue("133");
            await expect(p.getByLabel("Zone 3 upper bound in bpm")).toHaveValue("152");
            await expect(p.getByLabel("Zone 4 upper bound in bpm")).toHaveValue("171");
            await expect(p.getByTestId("zone-range-5")).toContainText("≥ 172");

            await p.getByRole("button", { name: "Save zones" }).click();
            await expect(p.locator(".zones-notice")).toContainText("recounted");
            expect(saved).toEqual([{ method: "MaxHr", maxHr: 190, restingHr: null, lthr: null, upperBounds: null }]);
        });
    });

    test("automatic zones can be saved as they are", async ({ page }, info) => {
        test.skip(allOff(info), "the section is hidden with the module off");
        const saved = await mock(page);
        await page.goto("/profile/body#zones");
        await settle(page);
        await page.getByRole("button", { name: "Save zones" }).click();
        await expect(page.locator(".zones-notice")).toContainText("Activities are being recounted");
        expect(saved).toEqual([{ method: "Automatic", maxHr: null, restingHr: null, lthr: null, upperBounds: null }]);
        await expect(page.getByRole("button", { name: "Save zones" })).toBeDisabled();
    });

    test("editing a bound sends the bounds, a bad bound blocks saving", async ({ page }, info) => {
        test.skip(allOff(info), "the section is hidden with the module off");
        const saved = await mock(page);
        await page.goto("/profile/body#zones");
        await settle(page);
        await page.getByRole("radio", { name: "Max HR" }).click();
        await page.getByLabel("Zone 2 upper bound in bpm").fill("100");
        await expect(page.getByRole("alert")).toContainText("above the previous");
        await expect(page.getByRole("button", { name: "Save zones" })).toBeDisabled();
        await page.getByLabel("Zone 2 upper bound in bpm").fill("130");
        await page.getByRole("button", { name: "Save zones" }).click();
        await expect(page.locator(".zones-notice")).toBeVisible();
        expect(saved).toEqual([{ method: "MaxHr", maxHr: 178, restingHr: null, lthr: null, upperBounds: [107, 130, 142, 160] }]);
    });

    test("the other methods ask for their own figures", async ({ page }, info) => {
        test.skip(allOff(info), "the section is hidden with the module off");
        await mock(page);
        await page.goto("/profile/body#zones");
        await settle(page);
        await page.getByRole("radio", { name: "HR reserve" }).click();
        await expect(page.getByRole("textbox", { name: "Resting heart rate" })).toHaveValue("52");
        await expect(page.getByLabel("Zone 1 upper bound in bpm")).toHaveValue("128");   // 52 + 60 % of (178 - 52)
        await page.getByRole("radio", { name: "Threshold" }).click();
        await expect(page.getByRole("textbox", { name: "Threshold heart rate" })).toHaveValue("");
        await expect(page.getByRole("textbox", { name: "Max heart rate" })).toHaveCount(0);
        await page.getByRole("textbox", { name: "Threshold heart rate" }).fill("170");
        await expect(page.getByLabel("Zone 1 upper bound in bpm")).toHaveValue("145");
    });

    test("with the module off the section is gone", async ({ page }, info) => {
        test.skip(!allOff(info), "needs a user with Cardio & routes off");
        await page.goto("/profile/body#zones");
        await settle(page);
        await expect(page.getByRole("heading", { name: "Heart-rate zones" })).toHaveCount(0);
        // The rail doesn't offer it from any other settings screen.
        await page.goto("/profile");
        await settle(page);
        await expect(page.getByRole("link", { name: "Heart-rate zones" })).toHaveCount(0);
    });
});
