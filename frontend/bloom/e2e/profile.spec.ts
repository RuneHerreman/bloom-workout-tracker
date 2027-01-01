import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";

// Nothing is written: saving is answered here.
test.describe("profile", () => {
    test("/profile (a changed name: discard it, or save it)", async ({ page }, info) => {
        const sent: { firstName: string }[] = [];
        await page.route(url => url.pathname.endsWith("/api/users/me"), (route, request) => {
            if (request.method() === "GET") return route.fallback();
            sent.push(request.postDataJSON());
            return route.fulfill({ status: 204 });
        });
        const card = page.locator("#account"), name = card.getByLabel("First name");
        const save = card.getByRole("button", { name: "Save" }), discard = card.getByRole("button", { name: "Discard" });
        await checkPage(page, "/profile", info, async () => {
            await expect(save).toBeDisabled();
            await expect(discard).toHaveCount(0);
            const before = await name.inputValue();
            await name.fill("Robin");
            // In words at every width, not an icon with an empty button beside it.
            await expect(save.getByText("Save")).toBeVisible();
            await expect(discard.getByText("Discard")).toBeVisible();
            await discard.click();
            await expect(name).toHaveValue(before);
            await name.fill("Robin");
        });
        await save.click();
        await expect(card.getByRole("status")).toHaveText("Saved");
        await expect(save).toBeDisabled();
        expect(sent.map(s => s.firstName)).toEqual(["Robin"]);
    });
});
