import { test } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { appRoutes, publicRoutes } from "./routes.ts";

test.describe("public pages", () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    for (const path of publicRoutes) test(path, async ({ page }, info) => checkPage(page, path, info));
});

test.describe("app pages", () => {
    for (const path of appRoutes) test(path, async ({ page }, info) => checkPage(page, path, info));
});
