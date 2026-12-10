import { expect, test } from "@playwright/test";
import { checkPage } from "./helpers.ts";

// A page that crashes, or can't be downloaded after a new version went live, shows Bloom's own error page instead of
// React Router's developer screen. The Insights page stands in for any page: its module is replaced in the dev server.
test.describe("error page", () => {
    test("/insights (a page that crashes)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one run per form factor");
        await page.route(url => url.pathname.endsWith("/features/insights/InsightsIndexPage.tsx"), route => route.fulfill({
            contentType: "text/javascript", body: "export default function InsightsIndexPage() { throw new Error('test crash'); }",
        }));
        await checkPage(page, "/insights", info, async p => {
            await expect(p.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
            await expect(p.getByRole("button", { name: "Reload" })).toBeVisible();
            await expect(p.getByRole("link", { name: "Go to the dashboard" })).toHaveAttribute("href", "/dashboard");
            await p.getByText("Technical details").click();
            await expect(p.getByRole("region", { name: "Error details" })).toContainText("test crash");
        });
    });

    test("/insights (a page from an older version)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one run per form factor");
        await page.route(url => url.pathname.endsWith("/features/insights/InsightsIndexPage.tsx"), route => route.abort());
        await checkPage(page, "/insights", info, async p => {
            await expect(p.getByRole("heading", { name: "Bloom was updated" })).toBeVisible();
            await expect(p.getByText("Technical details")).toHaveCount(0);
        });
    });
});
