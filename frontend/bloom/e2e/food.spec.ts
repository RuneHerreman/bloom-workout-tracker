import { expect, test, type Locator, type Page } from "@playwright/test";
import { checkPage } from "./helpers.ts";
import { settle } from "./layout.ts";

/** Secondary food actions (targets by hand, check-in settings, import) live in the header's ⋯ menu. */
async function openFoodMenuItem(page: Page, item: string) {
    await page.getByRole("button", { name: "Food actions" }).click();
    await page.getByRole("button", { name: item }).click();
}

/** The kit's time picker: the phone's own time field on touch, a button that shows the time elsewhere. */
async function expectTime(picker: Locator, time: string) {
    if (await picker.evaluate(el => el instanceof HTMLInputElement)) await expect(picker).toHaveValue(time);
    else await expect(picker).toHaveText(time);
}

// #108: the add-food dialog searches your foods and Open Food Facts. The e2e API runs with Open Food Facts off (no
// live calls), so the search answer is supplied here: one complete product and one without calories.
// Phones keep the goal behind the header's ⋯ menu; wider screens show it under the totals (expenditure lives in Insights).
async function openGoalLines(p: Page) {
    if ((p.viewportSize()?.width ?? 1280) > 768) return;
    await p.getByRole("button", { name: "Food actions" }).click();
    await p.getByRole("dialog", { name: "Food actions" }).getByRole("button", { name: "Goal" }).click();
}

test.describe("food search", () => {
    const searchAnswer = {
        foods: [],
        products: [
            { externalId: "3329770077003", source: "OpenFoodFacts", dataset: null, name: "Skyr nature 0%", brand: "Yoplait", complete: true,
              per100G: { kcal: 57, proteinG: 9.5, carbsG: 3.6, fatG: 0.5, fibreG: 0 }, servings: [{ name: "serving", grams: 150 }] },
            { externalId: "6111246721261", source: "OpenFoodFacts", dataset: null, name: "Skyr drink with a rather long product name from the database", brand: null, complete: false,
              per100G: { kcal: null, proteinG: 7.3, carbsG: 6.1, fatG: 12, fibreG: null }, servings: [] },
        ],
        onlineUnavailable: false,
    };

    async function openSearch(page: Page) {
        await page.route(url => url.pathname.endsWith("/api/food/search"),
            route => route.fulfill({ json: searchAnswer }));
        await page.getByRole("button", { name: "Search for a food" }).click();
        await page.getByRole("searchbox", { name: "Search foods or type a barcode" }).fill("skyr");
        await expect(page.getByRole("button", { name: /Skyr nature 0%/ })).toBeVisible();
    }

    test("/food (search: own foods and Open Food Facts, no camera: scan from a photo)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.addInitScript(() => Object.defineProperty(navigator, "mediaDevices", { value: undefined }));
        await checkPage(page, "/food", info, async p => {
            await openSearch(p);
            await expect(p.getByRole("heading", { name: "Open Food Facts" })).toBeVisible();
            await expect(p.getByText("values missing")).toBeVisible();
            // No camera: Scan stays, it reads the barcode from a photo.
            await expect(p.getByRole("button", { name: "Scan", exact: true })).toBeVisible();
        });
    });

    test("/food (search: the last results stay while the next ones load)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        let release = () => {};
        const held = new Promise<void>(resolve => { release = resolve; });
        await page.route(url => url.pathname.endsWith("/api/food/search"), async route => {
            if (new URL(route.request().url()).searchParams.get("q") !== "skyr") await held;
            await route.fulfill({ json: searchAnswer });
        });
        await page.goto("/food");
        await page.getByRole("button", { name: "Search for a food" }).click();
        const search = page.getByRole("searchbox", { name: "Search foods or type a barcode" });
        await search.fill("skyr");
        await expect(page.getByRole("button", { name: /Skyr nature 0%/ })).toBeVisible();
        await search.fill("skyr n");
        await expect(page.getByText("Searching Open Food Facts…")).toBeVisible();
        await expect(page.getByRole("button", { name: /Skyr nature 0%/ })).toBeVisible();
        release();
        await expect(page.getByText("Searching Open Food Facts…")).toBeHidden();
    });

    for (const theme of ["light", "dark"]) {
        test(`/food (search: nothing found offers a new food or a description${theme === "dark" ? ", dark" : ""})`, async ({ page }, info) => {
            test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
            if (theme === "dark") await page.addInitScript(() => localStorage.setItem("theme", "dark"));
            await page.route(url => url.pathname.endsWith("/api/food/search"),
                route => route.fulfill({ json: { foods: [], products: [], onlineUnavailable: false } }));
            // "Describe a meal" is off by default; its button only shows with it on.
            await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
                const response = await route.fetch();
                const json = await response.json();
                json.loggingAids.describeMeal = true;
                await route.fulfill({ response, json });
            });
            await checkPage(page, "/food", info, async p => {
                await p.getByRole("button", { name: "Search for a food" }).click();
                await p.getByRole("searchbox", { name: "Search foods or type a barcode" }).fill("zzqx nothing");
                await expect(p.getByText("No food matches “zzqx nothing”.")).toBeVisible();
                await expect(p.getByRole("button", { name: "Add as a new food" })).toBeVisible();
                await p.getByRole("button", { name: "Describe it" }).click();
                await expect(p.getByRole("textbox", { name: "Describe what you ate" })).toHaveValue("zzqx nothing");
                await p.getByRole("tab", { name: "Search" }).click();
                await p.getByRole("searchbox", { name: "Search foods or type a barcode" }).fill("zzqx nothing");
                await expect(p.getByRole("button", { name: "Add as a new food" })).toBeVisible();
            });
        });
    }

    test("/food (describe a meal: a generic match can be swapped and is saved on Log)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        const generic = (name: string, kcal: number) => ({ grams: 200, servingName: null, servingCount: null,
            food: { externalId: `usda:${kcal}`, source: "Generic", dataset: "USDA", name, brand: null, complete: true, servings: [],
                per100G: { kcal, proteinG: 3, carbsG: 28, fatG: 1, fibreG: 1 } } });
        const white = "Rice, white, long-grain, regular, enriched, cooked";
        const brown = "Rice, brown, long-grain, cooked";
        let saved: { externalId: string } | null = null;
        await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
            const response = await route.fetch();
            const json = await response.json();
            json.loggingAids.describeMeal = true;
            await route.fulfill({ response, json });
        });
        await page.route(url => url.pathname.endsWith("/api/food/parse"), route => route.fulfill({ json: { parts: [
            { text: "200 g rijst", name: "rijst", match: white, items: [], generic: [generic(white, 130), generic(brown, 123)] },
        ] } }));
        // Refused, so nothing lands on the seed user's day.
        await page.route(url => url.pathname.endsWith("/api/food/foods/from-database"), async route => {
            saved = route.request().postDataJSON();
            await route.fulfill({ status: 503, json: { failure: true, error: "Not now." } });
        });
        await checkPage(page, "/food", info, async p => {
            await p.getByRole("button", { name: "Search for a food" }).click();
            await p.getByRole("tab", { name: "Describe" }).click();
            const field = p.getByRole("textbox", { name: "Describe what you ate" });
            await field.fill("200 g rijst");
            await field.press("Enter");
            await p.getByRole("button", { name: /Plate 1/ }).click();
            await p.getByRole("button", { name: /rijst.*Rice, white/ }).click();
            await p.getByRole("button", { name: brown }).click();
            await expect(p.getByRole("button", { name: /rijst.*Rice, brown/ })).toBeVisible();
            await expect(p.getByRole("textbox", { name: /Amount of/ })).toHaveValue("200");
            expect(saved).toBeNull();
        });
        await page.getByRole("button", { name: /^Log 1 food/ }).click();
        await expect(page.getByRole("alert")).toContainText("Not now.");
        expect(saved).toMatchObject({ externalId: "usda:123" });
    });

    test("/food (search: a product without calories asks for them)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await checkPage(page, "/food", info, async p => {
            await openSearch(p);
            await p.getByRole("button", { name: /Skyr drink/ }).click();
            await expect(p.getByText("Open Food Facts has no calories for this product. Fill in what's missing from the label.")).toBeVisible();
            await expect(p.getByRole("textbox", { name: /^Protein/ })).toHaveValue("7.3");
            await expect(p.getByRole("textbox", { name: /^Calories/ })).toHaveValue("");
        });
    });

    test("/food (search: Open Food Facts unavailable)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await checkPage(page, "/food", info, async p => {
            // The real e2e API: Open Food Facts is switched off there, like a service that is down.
            await p.getByRole("button", { name: "Search for a food" }).click();
            await p.getByRole("searchbox", { name: "Search foods or type a barcode" }).fill("skyr");
            await expect(p.getByText("Online search isn't available right now. Your own foods still work.")).toBeVisible();
        });
    });
});

// #128: generic foods (USDA) come before Open Food Facts products, under one "Common" heading; their portions become servings.
// The e2e database has no generic foods (the import isn't run there), so the answers are supplied here.
test.describe("generic foods", () => {
    const medium = { name: "1 medium (7\" to 7-7/8\" long)", grams: 118 };
    const banana = { externalId: "usda:173944", source: "Generic", dataset: "USDA", name: "Bananas, raw", brand: null, complete: true,
        per100G: { kcal: 89, proteinG: 1.09, carbsG: 22.8, fatG: 0.33, fibreG: 2.6, other: { potassium: 358, vitamin_c: 8.7, sugars: 12.23 } },
        servings: [{ name: "1 cup, sliced", grams: 150 }, medium] };
    const searchAnswer = {
        foods: [],
        products: [
            banana,
            { externalId: "4012345678901", source: "OpenFoodFacts", dataset: null, name: "Banana", brand: "Chiquita", complete: true,
              per100G: { kcal: 90, proteinG: 1.1, carbsG: 20, fatG: 0.3, fibreG: 2 }, servings: [] },
        ],
        onlineUnavailable: false,
    };

    test("/food (search: common foods first, portions as servings)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        let saved: unknown = null;
        await page.route(url => url.pathname.endsWith("/api/food/search"), route => route.fulfill({ json: searchAnswer }));
        await page.route(url => url.pathname.endsWith("/api/food/foods/from-database"), async route => {
            saved = route.request().postDataJSON();
            await route.fulfill({ json: { created: true, food: { id: "0193a000-0000-7000-8000-0000000000b1", name: banana.name, brand: null,
                per100G: { ...banana.per100G }, servings: banana.servings, source: "Generic", externalId: banana.externalId, recipe: null } } });
        });
        await checkPage(page, "/food", info, async p => {
            await p.getByRole("button", { name: "Search for a food" }).click();
            await p.getByRole("searchbox", { name: "Search foods or type a barcode" }).fill("banana");
            const generic = p.getByRole("region", { name: "Common" });
            // One badge-free section: no per-row "verified" mark (food audit F10).
            await expect(generic.getByRole("button", { name: /Bananas, raw/ })).not.toContainText("USDA");
            // The common section comes first, Open Food Facts after it.
            const headings = p.getByRole("heading", { level: 3 });
            await expect(headings.filter({ hasText: /^(Common|Open Food Facts)$/ })).toHaveText(["Common", "Open Food Facts"]);
            await generic.getByRole("button", { name: /Bananas, raw/ }).click();
            await expect(p.getByRole("textbox", { name: "Amount" })).toBeVisible();
            await expect(p.getByRole("combobox", { name: "Unit" }).getByRole("option", { name: `${medium.name} (118 g)` })).toHaveCount(1);
            expect(saved).toBeNull(); // looking at a food doesn't save it
        });
        await page.getByRole("button", { name: "Add to plate" }).click();
        await expect.poll(() => saved).not.toBeNull();
        // The dataset's other nutrients go with the copy (#nutrients step 2).
        expect(saved).toMatchObject({ externalId: "usda:173944", source: "Generic", servings: banana.servings,
            per100G: { kcal: 89, other: { potassium: 358, vitamin_c: 8.7, sugars: 12.23 } } });
    });
});

// #137: a portion ("witte pens") added from the amount step, then used for that food.
test.describe("food portions", () => {
    const pens = { id: "0193a000-0000-7000-8000-0000000000c1", name: "Witte pens", brand: null, icon: null,
        per100G: { kcal: 240, proteinG: 12, carbsG: 6, fatG: 19, fibreG: null, other: { sodium: 800 } }, servings: [] as { name: string; grams: number }[],
        source: "Manual", externalId: null, recipe: null };
    const portion = { name: "witte pens", grams: 100 };

    /** The food on the server, with its portions; `puts` are the updates it got. */
    async function mockPens(page: Page, recent: unknown[] = []) {
        let food = pens;
        const puts: { servings: unknown; name: string }[] = [];
        await page.route(url => url.pathname.endsWith("/api/food/foods"),
            route => (route.request().method() === "GET" ? route.fulfill({ json: [food] }) : route.fallback()));
        await page.route(url => url.pathname.endsWith(`/api/food/foods/${pens.id}`), async route => {
            const body = route.request().postDataJSON();
            puts.push(body);
            food = { ...food, servings: body.servings };
            await route.fulfill({ json: food });
        });
        await page.route(url => url.pathname.endsWith("/api/food/recent"), route => route.fulfill({ json: { foods: recent } }));
        return puts;
    }

    async function openPens(page: Page) {
        await page.getByRole("button", { name: "Search for a food" }).click();
        await page.getByRole("searchbox", { name: "Search foods or type a barcode" }).fill("witte pens");
        await page.getByRole("region", { name: "Your foods" }).getByRole("button", { name: /Witte pens/ }).click();
    }

    test("/food (amount: a new portion, errors and Escape)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        const puts = await mockPens(page);
        await checkPage(page, "/food", info, async p => {
            await openPens(p);
            const unit = p.getByRole("combobox", { name: "Unit" });
            await unit.selectOption("piece");   // a food with no portion offers "piece" and asks what one weighs
            await expect(p.getByRole("textbox", { name: "Weight of one" })).toBeFocused();
            await expect(p.getByRole("textbox", { name: "Portion name" })).toHaveValue("piece");
            await p.keyboard.press("Escape"); // only the new portion closes
            await expect(p.getByRole("textbox", { name: "Amount" })).toBeFocused();
            await expect(unit).toHaveValue("g");

            await unit.selectOption("piece");
            await p.getByRole("textbox", { name: "Portion name" }).fill("piece");
            await p.getByRole("textbox", { name: "Weight of one" }).fill("0");
            await p.keyboard.press("Enter");
            await expect(p.getByRole("alert")).toHaveText("Enter what one portion weighs in grams.");
        });
        expect(puts).toHaveLength(0);
    });

    test("/food (amount: a new portion is saved, selected and logged)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        const puts = await mockPens(page);
        let logged: { items?: unknown[] } | null = null;
        // A plate goes to the server as one request (every item or none).
        await page.route(url => /\/api\/food\/days\/[\d-]+\/entries\/batch$/.test(url.pathname), async route => {
            logged = route.request().postDataJSON();
            await route.fulfill({ json: { entries: [], day: null } });
        });
        await checkPage(page, "/food", info, async p => {
            await openPens(p);
            await p.getByRole("combobox", { name: "Unit" }).selectOption("piece");
            await p.getByRole("textbox", { name: "Portion name" }).fill(portion.name);
            await p.getByRole("textbox", { name: "Weight of one" }).fill("100");
            await p.keyboard.press("Enter");
            await expect(p.getByRole("textbox", { name: "Amount" })).toHaveValue("1");
            await expect(p.getByRole("combobox", { name: "Unit" })).toHaveValue("s:witte pens");
        });
        expect(puts).toHaveLength(1);
        expect(puts[0]).toMatchObject({ name: "Witte pens", per100G: pens.per100G, servings: [portion] });
        expect(logged).toBeNull(); // Enter saved the portion, it didn't log
        await page.getByRole("button", { name: "Log 1 food · 240 kcal" }).click();
        await expect.poll(() => logged?.items?.[0]).toMatchObject({ foodId: pens.id, grams: 100, servingName: "witte pens", servingCount: 1 });
    });

    test("/food (amount: last time's portion and count, also from the search)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        const food = { ...pens, servings: [{ name: "slice", grams: 20 }, portion] };
        await mockPens(page, [{ food, grams: 200, servingName: "witte pens", servingCount: 2, timesLogged: 1, timesAround: 0 }]);
        await page.route(url => url.pathname.endsWith("/api/food/foods"), route => route.fulfill({ json: [food] }));
        await page.goto("/food");
        await settle(page);
        await openPens(page);
        await expect(page.getByRole("textbox", { name: "Amount" })).toHaveValue("2");
        await expect(page.getByRole("combobox", { name: "Unit" })).toHaveValue("s:witte pens");
    });

    test("/food (amount: last logged in grams opens on grams, even when the food has portions)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        const food = { ...pens, servings: [{ name: "slice", grams: 20 }, portion] };
        await mockPens(page, [{ food, grams: 137, servingName: null, servingCount: null, timesLogged: 1, timesAround: 0 }]);
        await page.route(url => url.pathname.endsWith("/api/food/foods"), route => route.fulfill({ json: [food] }));
        await page.goto("/food");
        await settle(page);
        await openPens(page);
        await expect(page.getByRole("textbox", { name: "Amount" })).toHaveValue("137");
        await expect(page.getByRole("combobox", { name: "Unit" })).toHaveValue("g");
    });
});

// #109: the add-food sheet opens on what was eaten lately and the saved meals; the day, or entries picked from it, can
// be copied or saved as a meal. The answers are supplied here so the screenshots don't depend on what other tests logged.
test.describe("faster food logging", () => {
    const per100G = { kcal: 370, proteinG: 13, carbsG: 60, fatG: 7, fibreG: 10 };
    const oats = { id: "0193a000-0000-7000-8000-000000000001", name: "Rolled oats", brand: "Store brand", per100G,
        servings: [], source: "Manual", externalId: null, recipe: null };
    const recent = { foods: [
        { food: oats, grams: 200, servingName: null, servingCount: null, timesLogged: 3 },
        { food: { ...oats, id: "0193a000-0000-7000-8000-000000000002", name: "Semi-skimmed milk", brand: null,
            per100G: { kcal: 47, proteinG: 3.5, carbsG: 4.8, fatG: 1.5, fibreG: null } }, grams: 250, servingName: null, servingCount: null, timesLogged: 2 },
    ] };
    const savedMeals = { meals: [{ id: "0193a000-0000-7000-8000-0000000000aa", name: "Usual breakfast with a fairly long name", totals: { kcal: 857.5, proteinG: 34.8, carbsG: 132, fatG: 17.8, fibreG: 20 },
        items: [{ foodId: oats.id, name: oats.name, brand: oats.brand, grams: 200, servingName: null, servingCount: null, nutrients: { kcal: 740, proteinG: 26, carbsG: 120, fatG: 14, fibreG: 20 } }] }] };

    async function mockFood(page: Page, recentFoodsFirst = true) {
        await page.route(url => url.pathname.endsWith("/api/food/recent"), route => route.fulfill({ json: recent }));
        await page.route(url => url.pathname.endsWith("/api/food/saved-meals"),
            route => (route.request().method() === "GET" ? route.fulfill({ json: savedMeals }) : route.fallback()));
        if (!recentFoodsFirst) {
            await page.route(url => url.pathname.endsWith("/api/users/me/preferences"), async route => {
                if (route.request().method() !== "GET") return route.fallback();
                const response = await route.fetch();
                const json = await response.json();
                json.loggingAids.recentFoodsFirst = false;
                await route.fulfill({ response, json });
            });
        }
    }

    test("/food (add: recent foods first, with last time's amount)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockFood(page);
        await checkPage(page, "/food", info, async p => {
            await p.getByRole("button", { name: "Search for a food" }).click();
            const recentList = p.getByRole("region", { name: "Recent" });
            await expect(recentList.getByRole("button").first()).toContainText("Rolled oats");
            await expect(recentList.getByRole("button").first()).toContainText("200 g");
            await recentList.getByRole("button").first().click();
            await expect(p.getByRole("textbox", { name: "Amount" })).toHaveValue("200");
        });
    });

    test("/food (add: Recent foods first off opens on search)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockFood(page, false);
        await page.goto("/food");
        await settle(page);
        await page.getByRole("button", { name: "Search for a food" }).click();
        await expect(page.getByRole("searchbox", { name: "Search foods or type a barcode" })).toBeFocused();
        await expect(page.getByRole("region", { name: "Recent" })).toHaveCount(0);
    });

    // #nutrients step 1: a new food in three steps; the label's other nutrients are optional, per serving turned per 100 g.
    test("/food (new food: steps, icon, more nutrients per serving)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        let sent: { icon?: string | null; per100G: { kcal: number; other?: Record<string, number> }; servings: { name: string; grams: number }[] } | null = null;
        await page.route(url => url.pathname.endsWith("/api/food/foods"), async route => {
            if (route.request().method() !== "POST") return route.fallback();
            sent = route.request().postDataJSON();
            await route.fulfill({ status: 400, json: { error: "Not saved in this test." } });
        });
        await page.goto("/food");
        await settle(page);
        await page.getByRole("button", { name: "Search for a food" }).click();
        const sheet = page.getByRole("dialog");
        await sheet.getByRole("tab", { name: "Library" }).click();
        await sheet.getByRole("button", { name: "New food", exact: true }).click();

        await sheet.getByRole("textbox", { name: /^Food name/ }).fill("Wholegrain bread");
        await sheet.getByRole("button", { name: "Edit icon" }).click();
        await sheet.getByRole("radio", { name: "🥖" }).click();
        await sheet.getByRole("button", { name: "Select icon" }).click();
        await sheet.getByRole("button", { name: "Next", exact: true }).click();

        await sheet.getByRole("textbox", { name: /^Serving weight/ }).fill("50");
        await sheet.getByRole("textbox", { name: "Serving name" }).fill("slice");
        await sheet.getByRole("button", { name: "Next", exact: true }).click();

        await expect(sheet.getByText("Values per slice (50 g)")).toBeVisible();
        await sheet.getByRole("textbox", { name: /^Calories/ }).fill("125");
        await sheet.getByRole("textbox", { name: /^Protein/ }).fill("5");
        await sheet.getByRole("textbox", { name: /^Fat/ }).fill("2");
        await sheet.getByRole("textbox", { name: /^Carbs/ }).fill("20");
        await sheet.getByRole("textbox", { name: /^Sodium/ }).fill("225");
        await sheet.getByRole("textbox", { name: /^B1, thiamine/ }).fill("0,1");
        await sheet.getByRole("button", { name: "Add food", exact: true }).click();

        await expect(sheet.getByRole("alert")).toHaveText("Not saved in this test.");
        expect(sent).not.toBeNull();
        expect(sent!.icon).toBe("🥖");
        expect(sent!.per100G.kcal).toBe(250);
        expect(sent!.per100G.other).toEqual({ sodium: 450, b1_thiamine: 0.2 });
        expect(sent!.servings).toEqual([{ name: "slice", grams: 50 }]);
    });

    // MacroFactor's library: saved meals live there, next to your foods and recipes, not in the search list.
    test("/food (library: saved meals, sorted foods)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        await mockFood(page);
        await page.route(url => url.pathname.endsWith("/api/food/foods"),
            route => (route.request().method() === "GET" ? route.fulfill({ json: [oats] }) : route.fallback()));
        await page.goto("/food");
        await settle(page);
        await page.getByRole("button", { name: "Search for a food" }).click();
        await page.getByRole("tab", { name: "Library" }).click();
        await expect(page.getByRole("dialog").getByRole("button", { name: /Rolled oats/ })).toBeVisible();
        await page.getByRole("radio", { name: "Meals" }).click();
        await expect(page.getByRole("region", { name: "Saved meals" })).toContainText("Usual breakfast");
        await page.getByRole("searchbox", { name: "Filter the library" }).fill("lunch");
        await expect(page.getByText("No saved meal matches.")).toBeVisible();
    });

    /** The editor's + opens the food search; picking a food with an amount adds it to the list. */
    async function addOats(p: Page, grams: string) {
        await p.getByRole("button", { name: "Add food", exact: true }).click();
        const sheet = p.getByRole("dialog").last();   // over the editor
        await sheet.getByRole("searchbox", { name: "Search foods or type a barcode" }).fill("rolled oats");
        await sheet.getByRole("button", { name: /Rolled oats/ }).first().click();
        await sheet.getByRole("textbox", { name: "Amount" }).fill(grams);
        await sheet.getByRole("button", { name: "Add", exact: true }).click();
        await expect(p.getByRole("textbox", { name: "Amount of Rolled oats" })).toHaveValue(grams);
    }

    async function mockOats(page: Page, extra: object[] = []) {
        await page.route(url => url.pathname.endsWith("/api/food/foods"),
            route => (route.request().method() === "GET" ? route.fulfill({ json: [oats, ...extra] }) : route.fallback()));
        await page.route(url => url.pathname.endsWith("/api/food/search"),
            route => route.fulfill({ json: { foods: [], products: [], onlineUnavailable: false } }));
    }

    test("/food (library: new recipe opens in the popup)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.goto("/food");
        await settle(page);
        await page.getByRole("button", { name: "Search for a food" }).click();
        await page.getByRole("tab", { name: "Library" }).click();
        await page.getByRole("radio", { name: "Recipes" }).click();
        await page.getByRole("button", { name: "New recipe" }).click();
        await expect(page).toHaveURL(/\/food$/);   // in the popup, not a page of its own
        for (const name of ["Name", "Description", "Weight once cooked", "Servings"])
            await expect(page.getByRole("textbox", { name, exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "Choose icon" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Add food", exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "Add step" })).toBeVisible();
    });

    test("/food/recipes/new (foods, steps, cooked weight and servings)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        let sent: { ingredients: { grams: number }[]; steps: string[]; cookedGrams: number; servings: number } | null = null;
        await mockFood(page);
        await mockOats(page);
        await page.route(url => url.pathname.endsWith("/api/food/recipes"), async route => {
            sent = route.request().postDataJSON();
            await route.fulfill({ status: 201, json: { ...oats, id: "0193a000-0000-7000-8000-0000000000c1", name: "Overnight oats" } });
        });
        await checkPage(page, "/food?library=recipes&edit=new", info, async p => {
            await p.getByRole("textbox", { name: "Name", exact: true }).fill("Overnight oats");
            await addOats(p, "400");
            await p.getByRole("textbox", { name: "Weight once cooked" }).fill("1000");
            await p.getByRole("textbox", { name: "Servings" }).fill("4");
            const per = p.locator(".food-editor-per");
            await expect(per).toContainText("148");          // 1480 kcal over 1000 g
            await expect(per).toContainText("Per serving (250 g)");
            for (const [i, text] of ["Mix", "Wait", "Typo"].entries()) {
                await p.getByRole("button", { name: "Add step" }).click();
                await p.getByRole("textbox", { name: `Step ${i + 1}` }).fill(text);
            }
            await p.getByRole("button", { name: "Remove Step 3" }).click();
            await p.getByRole("button", { name: "Move Step 2, 2 of 2" }).press("ArrowUp");
            await expect(p.getByRole("textbox", { name: "Step 1" })).toHaveValue("Wait");
        });
        await page.getByRole("button", { name: "Save recipe" }).click();
        await expect(page.getByRole("tab", { name: "Library" })).toHaveAttribute("aria-selected", "true");
        expect(sent).toMatchObject({ ingredients: [{ grams: 400 }], steps: ["Wait", "Mix"], cookedGrams: 1000, servings: 4 });
    });

    test("/food/meals/new (foods only)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        let sent: { name: string; foods: { grams: number }[] } | null = null;
        await mockFood(page);
        await mockOats(page);
        await page.route(url => url.pathname.endsWith("/api/food/saved-meals"), async route => {
            if (route.request().method() !== "POST") return route.fallback();
            sent = route.request().postDataJSON();
            await route.fulfill({ status: 201, json: savedMeals.meals[0] });
        });
        await checkPage(page, "/food?library=meals&edit=new", info, async p => {
            await p.getByRole("textbox", { name: "Name", exact: true }).fill("Porridge");
            await addOats(p, "80");
            await expect(p.getByRole("button", { name: "Add step" })).toHaveCount(0);
            await expect(p.getByRole("textbox", { name: "Weight once cooked" })).toHaveCount(0);
        });
        await page.getByRole("button", { name: "Save meal" }).click();
        await expect(page.getByRole("region", { name: "Saved meals" })).toContainText("Usual breakfast");
        expect(sent).toMatchObject({ name: "Porridge", foods: [{ grams: 80 }] });
    });

    test("/food (library: a meal's menu edits it in the popup)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        let sent: { name: string; items: { grams: number }[] } | null = null;
        await mockFood(page);
        await mockOats(page);
        await page.route(url => url.pathname.includes("/api/food/saved-meals/"), async route => {
            sent = route.request().postDataJSON();
            await route.fulfill({ json: savedMeals.meals[0] });
        });
        await page.goto("/food");
        await settle(page);
        await page.getByRole("button", { name: "Search for a food" }).click();
        await page.getByRole("tab", { name: "Library" }).click();
        await page.getByRole("radio", { name: "Meals" }).click();
        await page.getByRole("button", { name: `Actions for ${savedMeals.meals[0].name}` }).click();
        await page.getByRole("button", { name: "Edit", exact: true }).click();
        await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(savedMeals.meals[0].name);
        await page.getByRole("textbox", { name: "Amount of Rolled oats" }).fill("150");
        await page.getByRole("button", { name: "Save meal" }).click();
        await expect(page.getByRole("region", { name: "Saved meals" })).toBeVisible();
        expect(sent).toMatchObject({ name: savedMeals.meals[0].name, items: [{ grams: 150 }] });
    });

    test("/food (a shared recipe file fills the editor in the popup, and closing asks first)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        await mockOats(page);
        await page.goto("/food/recipes/new");   // an old link opens the popup
        const chooser = page.waitForEvent("filechooser");
        await page.getByRole("button", { name: "Import", exact: true }).click();
        await (await chooser).setFiles({ name: "porridge.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
            format: "bloom.recipe", version: 1, name: "Shared porridge", icon: null, description: null, steps: ["Stir"], cookedGrams: null, servings: 2,
            ingredients: [{ food: { name: "Oats", brand: null, icon: null, per100G, servings: [], origin: null }, grams: 120, servingName: null, servingCount: null }],
        })) });
        await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Shared porridge");
        await expect(page.getByRole("textbox", { name: "Amount of Oats" })).toHaveValue("120");
        await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
        await expect(page.getByRole("dialog", { name: "Unsaved changes" })).toBeVisible();
    });

    test("/food (library: a recipe shows its steps and edits in the popup)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        const recipe = { ...oats, id: "0193a000-0000-7000-8000-0000000000c2", name: "Porridge", brand: null, source: "Recipe", recipe: {
            ingredients: [{ foodId: oats.id, name: oats.name, grams: 100, per100G, servingName: null, servingCount: null }],
            cookedGrams: null, servings: null, totalGrams: 100, description: "Warm breakfast", steps: ["Boil the milk", "Stir in the oats"],
        } };
        await mockOats(page, [recipe]);
        await page.goto("/food");
        await settle(page);
        await page.getByRole("button", { name: "Search for a food" }).click();
        await page.getByRole("tab", { name: "Library" }).click();
        await page.getByRole("radio", { name: "Recipes" }).click();
        await page.getByRole("button", { name: /Porridge/ }).first().click();
        await expect(page.getByRole("region", { name: "Steps" }).getByRole("listitem")).toHaveText(["Boil the milk", "Stir in the oats"]);
        await page.getByRole("button", { name: "Edit recipe" }).click();
        await expect(page).toHaveURL(/\/food$/);   // still in the popup
        await expect(page.getByRole("textbox", { name: "Step 2" })).toHaveValue("Stir in the oats");
        await expect(page.getByRole("textbox", { name: "Amount of Rolled oats" })).toHaveValue("100");
    });

    test("/food (plate: bars without targets, change an item's amount)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockFood(page);
        await page.route(url => url.pathname.endsWith("/api/food/targets"), route => route.fulfill({ json: { targets: null } }));
        await checkPage(page, "/food", info, async p => {
            await p.getByRole("button", { name: "Search for a food" }).click();
            const dialog = p.getByRole("dialog");
            // A pick opens at last time's amount; no separate quick + button.
            await dialog.getByRole("button", { name: /Rolled oats/ }).first().click();
            await expect(dialog.getByRole("textbox", { name: "Amount" })).toHaveValue("200");
            await dialog.getByRole("button", { name: "Add to plate" }).click();
            await dialog.getByRole("button", { name: /^Plate/ }).click();
            // Without targets the plate's bar is its share of the day, and there's no target tick.
            const fills = dialog.locator(".food-meter-fill");
            await expect(fills).toHaveCount(4);
            for (const w of await fills.evaluateAll(els => els.map(e => e.getBoundingClientRect().width))) expect(w).toBeGreaterThan(0);
            await expect(dialog.locator(".food-meter-tick")).toHaveCount(0);
            await expect(dialog.getByText("740 kcal in plate")).toBeVisible();

            // The amount is a text box on the plate itself.
            await dialog.getByRole("textbox", { name: /^Amount of Rolled oats/ }).fill("100");
            await expect(dialog.getByText("370 kcal in plate")).toBeVisible();
            await expect(dialog.getByRole("button", { name: "Log 1 food · 370 kcal" })).toBeVisible();
        });
    });

    test("/food (copy or save picked entries)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        const entry = (id: string, name: string, grams: number) => ({
            id, clientId: null, name, brand: null, foodId: oats.id, grams, servingName: null, servingCount: null,
            nutrients: { kcal: grams * 3.7, proteinG: 13, carbsG: 60, fatG: 7, fibreG: null }, per100G, loggedAt: "2026-12-05T08:10:00Z",
        });
        await page.route(url => /\/api\/food\/days\/\d{4}-\d{2}-\d{2}$/.test(url.pathname), route => route.fulfill({ json: {
            date: "2026-12-05", status: "Complete", totals: { kcal: 1110, proteinG: 26, carbsG: 120, fatG: 14, fibreG: null },
            entries: [entry("0193a000-0000-7000-8000-0000000000e1", "Rolled oats", 200), entry("0193a000-0000-7000-8000-0000000000e2", "Rolled oats again", 100)],
        } }));
        await checkPage(page, "/food", info, async p => {
            await expect(p.getByRole("button", { name: "Copy or save the day" })).toBeVisible();
            await p.getByRole("button", { name: "Select" }).click();
            await p.getByRole("checkbox", { name: /Rolled oats again/ }).check();
            await expect(p.getByText("1 selected")).toBeVisible();
            await p.getByRole("button", { name: "Copy or save", exact: true }).click();
            const dialog = p.getByRole("dialog");
            // The kit date picker, on touch too: a button with the date ("12 Dec 2026").
            await expect(dialog.getByLabel("Copy the entry to")).toHaveText(/^\d{1,2} \w{3} \d{4}$/);
            await expect(dialog.getByRole("textbox", { name: "Save as a meal" })).toBeVisible();
        });
    });
});

// #110: the expenditure estimate on the Food page, and the energy balance page on Insights (#260). The answers are
// supplied here so the screenshots show a full 12 weeks whatever other tests logged.
test.describe("expenditure estimate", () => {
    const formula = { kcal: 2710, quality: "Formula", reason: "needs a week of logging", formulaKcal: 2710, weeks: [] };
    function twelveWeeks() {
        const monday = new Date();
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        return Array.from({ length: 12 }, (_, i) => {
            const d = new Date(monday);
            d.setDate(d.getDate() - 7 * (11 - i));
            const weekStart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            return { weekStart, intakeKcal: i === 3 ? null : 2450 + ((i * 137) % 240), completeDays: i === 3 ? 0 : 6,
                expenditureKcal: 2700 + i * 25, trendKg: Math.round((84 - i * 0.35) * 100) / 100 };
        });
    }
    const mockExpenditure = (page: Page, body: unknown) =>
        page.route(url => url.pathname.endsWith("/api/food/expenditure"), route => route.fulfill({ json: { expenditure: body } }));

    // Food no longer shows expenditure (food audit F14: its ⋯ sheet is only the goal); it lives in Insights, tested below.
    test("/food (the goal sheet has no expenditure line)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockExpenditure(page, formula);
        await checkPage(page, "/food", info, async p => {
            await openGoalLines(p);
            await expect(p.getByText("~2,710 kcal")).toHaveCount(0);
        });
    });

    for (const theme of ["light", "dark"]) {
        test(`/insights/expenditure (with MacroFactor, ${theme})`, async ({ page }, info) => {
            test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
            if (theme === "dark") await page.addInitScript(() => localStorage.setItem("theme", "dark"));
            const weeks = twelveWeeks().map((w, i) => ({ ...w, importedKcal: i < 6 ? 2850 + i * 20 : null }));
            await mockExpenditure(page, { kcal: 2980, quality: "Medium", reason: null, formulaKcal: 2710, weeks });
            await checkPage(page, "/insights/expenditure", info, async p => {
                await expect(p.locator(".ui-legend")).toContainText("MacroFactor");
                await expect(p.locator('.tchart path[stroke="var(--chart-2)"]')).toHaveCount(1);
            });
        });
    }

    // #260: burn against intake per day, with the week's verdict.
    const energyWeek = () => {
        const weekStart = twelveWeeks()[11].weekStart;
        const days = Array.from({ length: 7 }, (_, i) => {
            const d = new Date(`${weekStart}T12:00:00Z`);
            d.setUTCDate(d.getUTCDate() + i);
            const counted = i < 5;
            return { date: d.toISOString().slice(0, 10), burnKcal: i < 6 ? 2850 : null, intakeKcal: i < 6 ? 2400 : null,
                balanceKcal: counted ? -450 : null, estimated: i === 1, inProgress: i === 5 };
        });
        return { weekStart, days, countedDays: 5, burnKcal: 14250, intakeKcal: 12000, balanceKcal: -450,
            verdict: "Deficit", weeklyKg: -0.41, anchored: false };
    };

    for (const theme of ["light", "dark"]) {
        test(`/insights/energy-balance (a week, ${theme})`, async ({ page }, info) => {
            const allOff = info.project.name.endsWith("-all-off");
            if (theme === "dark") await page.addInitScript(() => localStorage.setItem("theme", "dark"));
            await page.route(url => url.pathname.endsWith("/api/food/energy-balance"),
                route => route.fulfill({ json: { balance: { missing: [], weeks: [energyWeek()] } } }));
            await checkPage(page, "/insights/energy-balance", info, async p => {
                if (allOff) {
                    // Nutrition off: the module-off page, and nothing is fetched or worked out for it.
                    await expect(p.getByText("Energy balance is turned off")).toBeVisible();
                    return;
                }
                await expect(p.getByRole("heading", { name: "Deficit" })).toBeVisible();
                await expect(p.getByText("5/7 days complete")).toBeVisible();
                await expect(p.getByText("In progress")).toBeVisible();
                await p.getByRole("button", { name: "About Burned" }).click();
                await expect(p.getByText(/Not checked against your weight yet/)).toBeVisible();
            });
        });
    }

    test("/insights/energy-balance (what is missing)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.route(url => url.pathname.endsWith("/api/food/energy-balance"),
            route => route.fulfill({ json: { balance: { missing: ["height"], weeks: [] } } }));
        await checkPage(page, "/insights/energy-balance", info, async p => {
            // Asked on the spot, and only what's missing.
            const details = p.getByRole("form", { name: "A few details first" });
            await expect(details.getByRole("textbox", { name: "Height" })).toBeVisible();
            await expect(details.getByRole("textbox")).toHaveCount(1);
        });
    });

    test("/insights/expenditure (dark)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await mockExpenditure(page, { kcal: 2980, quality: "Medium", reason: null, formulaKcal: 2710, weeks: twelveWeeks() });
        await checkPage(page, "/insights/expenditure", info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.getByText("Current estimate")).toBeVisible();
            await expect(p.getByText("Medium")).toBeVisible();
        });
    });
});

// #111: the weekly check-in on the Food page. The answers are supplied here so every viewport shows the same
// suggestion, whatever other tests logged.
test.describe("weekly check-in", () => {
    const goal = { goal: "Lose", ratePct: 0.5, proteinPerKg: 2.2, split: "Balanced", checkInDay: "Monday" };
    const checkIn = {
        id: "6f1b8f5e-1d3a-4b7e-9a51-3c2f0f6f2a11", weekStart: "2026-12-07", expenditureKcal: 2800, previousKcal: 2510,
        kcal: 2360, proteinG: 175, carbsG: 270, fatG: 65, floorApplied: false, limited: true, status: "Pending",
    };
    const mockCheckIn = (page: Page, body: unknown) =>
        page.route(url => url.pathname.endsWith("/api/food/check-in"), route =>
            route.request().method() === "GET" ? route.fulfill({ json: body }) : route.fallback());

    test("/food (weekly check-in waiting)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockCheckIn(page, { enabled: true, goal, checkIn });
        await checkPage(page, "/food", info, async p => {
            const block = p.getByRole("region", { name: "Weekly check-in" });
            await expect(block).toContainText("2,360 kcal");
            await expect(block).toContainText("−150 from now");
            await expect(block).toContainText("Held to 150 kcal");
            await expect(block.getByRole("button", { name: "Accept" })).toBeVisible();
        });
    });

    test("/food (weekly check-in waiting, dark)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await mockCheckIn(page, { enabled: true, goal, checkIn: { ...checkIn, limited: false, floorApplied: true } });
        await checkPage(page, "/food", info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.getByRole("region", { name: "Weekly check-in" })).toContainText("safe minimum");
        });
    });

    test("/food (weekly check-in accepted)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        await mockCheckIn(page, { enabled: true, goal, checkIn });
        let accepted: unknown = null;
        await page.route(url => url.pathname.endsWith(`/api/food/check-ins/${checkIn.id}/accept`), route => {
            accepted = route.request().postDataJSON();
            return route.fulfill({ json: { from: "2026-12-07", kcal: 2360, proteinG: 175, carbsG: 270, fatG: 65 } });
        });
        await page.goto("/food");
        await page.getByRole("region", { name: "Weekly check-in" }).getByRole("button", { name: "Accept" }).click();

        await expect(page.getByText("New targets from today; earlier days keep theirs.")).toBeVisible();
        await expect(page.getByRole("region", { name: "Weekly check-in" })).toHaveCount(0);
        expect(accepted).toMatchObject({ from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    });

    // #130: more calories on training days. At 320 px nothing may need sideways scrolling, the option trays included.
    test("/food (goal dialog, more on training days)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockCheckIn(page, { enabled: true, goal: { ...goal, trainingShiftPct: 0 }, checkIn: null });
        let saved: unknown = null;
        await page.route(url => url.pathname.endsWith("/api/food/goal"), route => {
            saved = route.request().postDataJSON();
            return route.fulfill({ status: 500, json: { error: "Not saved in this test." } });
        });
        await checkPage(page, "/food", info, async p => {
            await openFoodMenuItem(p, "Check-in settings");
            const dialog = p.getByRole("dialog", { name: "Goal and weekly check-in" });
            await expect(dialog.getByRole("radio", { name: "Same every day" })).toBeChecked();
            await dialog.getByRole("radio", { name: "More on training days" }).click();
            await expect(dialog.getByRole("radio", { name: "+10%" })).toBeChecked();
            for (const tray of await dialog.getByRole("radiogroup").all())
                expect(await tray.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
            await dialog.getByRole("radio", { name: "+15%" }).click();
            await dialog.getByRole("button", { name: "Save goal" }).click();
            await expect(dialog.getByRole("alert")).toBeVisible();
            expect(saved).toMatchObject({ trainingShiftPct: 15, from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
            await dialog.getByRole("radio", { name: "More on training days" }).scrollIntoViewIfNeeded();
        });
    });

    test("/food (training day)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        const average = { kcal: 2500, proteinG: 160, carbsG: 300, fatG: 70 };
        let trained = false;
        await page.route(url => url.pathname.endsWith("/api/food/targets"), route => route.fulfill({ json: { targets: trained
            ? { from: "2026-12-07", kcal: 2750, proteinG: 160, carbsG: 363, fatG: 70, dayKind: "Training", average }
            : { from: "2026-12-07", kcal: 2167, proteinG: 160, carbsG: 217, fatG: 70, dayKind: "Rest", average } } }));
        await checkPage(page, "/food", info, async p => {
            await expect(p.getByText("Rest day · 2,167 kcal")).toBeVisible();
            // A workout gets logged in between; reopening the page (no reload) shows the training targets.
            trained = true;
            await p.getByRole("link", { name: /Dashboard|Home/ }).first().click();
            // Not just the URL: the next page loads lazily, and going back before it shows never closes Food.
            await expect(p.getByRole("heading", { name: "Food", level: 1 })).toHaveCount(0);
            await p.goBack();
            await expect(p.getByText("Training day · 2,750 kcal")).toBeVisible();
            // Editing is on the weekly average, not on today's share of it.
            if (info.project.name === "desktop") {
                await openFoodMenuItem(p, "Edit targets by hand");
                await expect(p.getByRole("dialog").getByLabel(/Calories/)).toHaveValue("2500");
            }
        });
    });

    // Without a goal, Food sends you to the macro calculator, where "Use as my plan" saves it.
    test("/food (no goal: set up your plan in the calculator)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockCheckIn(page, { enabled: true, goal: null, checkIn: null });
        await checkPage(page, "/food", info, async p => {
            await openGoalLines(p);
            await expect(p.getByRole("link", { name: "Set goal" })).toHaveAttribute("href", "/calculators/macros");
        });
    });
});

// The day as an hourly timeline (MacroFactor-style): each hour shows its foods and totals and can take food; adding
// fills a plate that logs in one go at the hour picked. The day is mocked; logging is caught, nothing is saved.
test.describe("food timeline", () => {
    const today = new Date();
    const at = (h: number, m: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m).toISOString();
    const entry = (id: string, name: string, kcal: number, loggedAt: string) => ({
        id, clientId: null, name, brand: null, foodId: "0193a000-0000-7000-8000-000000000001", grams: 100, servingName: null, servingCount: null,
        nutrients: { kcal, proteinG: 20, carbsG: 30, fatG: 10, fibreG: null }, // 100 g, so per 100 g is the same
        per100G: { kcal, proteinG: 20, carbsG: 30, fatG: 10, fibreG: null }, loggedAt, imported: false,
    });

    async function mockDay(page: Page) {
        await page.route(url => /\/api\/food\/days\/\d{4}-\d{2}-\d{2}$/.test(url.pathname), route => route.fulfill({ json: {
            date: "2026-12-06", status: "Open", totals: { kcal: 600, proteinG: 60, carbsG: 90, fatG: 30, fibreG: null },
            entries: [
                entry("0193a000-0000-7000-8000-0000000000e1", "Overnight oats", 350, at(8, 10)),
                entry("0193a000-0000-7000-8000-0000000000e2", "Banana", 100, at(8, 40)),
                entry("0193a000-0000-7000-8000-0000000000e3", "Chicken wrap", 150, at(12, 30)),
            ],
        } }));
    }

    test("/food (timeline: hours with their foods and totals)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockDay(page);
        await checkPage(page, "/food", info, async p => {
            const eight = p.getByRole("listitem").filter({ has: p.getByText("08:00", { exact: true }) });
            await expect(eight).toContainText("450 kcal");
            await expect(eight.getByRole("button", { name: /^Overnight oats/ })).toBeVisible();
            await expect(eight.getByRole("button", { name: /^Banana/ })).toBeVisible();
            await expect(p.getByRole("button", { name: "Add food at 06:00" })).toBeVisible(); // waking hours show even when empty
            // Phones open the log at the first food, which folds the week strip away; back at the top it's there again.
            await p.locator(".app-main").evaluate(m => m.scrollTo(0, 0));
            await expect(p.getByRole("navigation", { name: /^Week of/ }).getByRole("button", { name: /^\w+day \d+ \w+/ })).toHaveCount(7);
        });
    });

    test("/food (scrolling folds the week strip once, and the log doesn't jump)", async ({ page }, info) => {
        test.skip(info.project.name !== "phone", "the strip only folds on a phone");
        await mockDay(page);
        await page.goto("/food");
        await expect(page.getByRole("button", { name: /^Overnight oats/ })).toBeVisible();
        await page.locator(".app-main").evaluate(main => {
            main.scrollTo(0, 0);
            const top = document.querySelector(".food-top")!, log = document.querySelector(".food-hours")!;
            const seen = { folds: 0, places: new Set<number>() };
            (window as unknown as { seen: typeof seen }).seen = seen;
            new MutationObserver(records => records.forEach(r => { if ((r.oldValue ?? "").includes("is-folded") !== top.classList.contains("is-folded")) seen.folds++; }))
                .observe(top, { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
            const look = () => { seen.places.add(Math.round(log.getBoundingClientRect().top + main.scrollTop)); requestAnimationFrame(look); };
            look();
        });
        await page.mouse.move(200, 500);
        // Just past where it folds: a page that got shorter there went back up and unfolded it, over and over.
        for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 10); await page.waitForTimeout(50); }
        await expect(page.locator(".food-top")).toHaveClass(/is-folded/);
        await page.waitForTimeout(400);
        expect(await page.evaluate(() => { const { folds, places } = (window as unknown as { seen: { folds: number; places: Set<number> } }).seen; return { folds, places: places.size }; }))
            .toEqual({ folds: 1, places: 1 });
    });

    test("/food (timeline: entries at the same minute show the time once)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one run per form factor");
        await page.route(url => /\/api\/food\/days\/\d{4}-\d{2}-\d{2}$/.test(url.pathname), route => route.fulfill({ json: {
            date: "2026-12-06", status: "Open", totals: { kcal: 450, proteinG: 40, carbsG: 60, fatG: 20, fibreG: null },
            entries: [
                entry("0193a000-0000-7000-8000-0000000000e1", "Overnight oats", 350, at(8, 10)),
                entry("0193a000-0000-7000-8000-0000000000e2", "Banana", 100, at(8, 10)),
            ],
        } }));
        await checkPage(page, "/food", info, async p => {
            const times = p.locator(".food-entry-time");
            await expect(times).toHaveCount(2);
            expect(await times.allTextContents()).toEqual(["08:10", ""]);
        });
    });

    test("/food (timeline: hovering an entry offers a quick remove)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one run per form factor");
        await mockDay(page);
        const removed: string[] = [];
        await page.route(url => /\/api\/food\/days\/[\d-]+\/entries\/[\w-]+$/.test(url.pathname), async route => {
            if (route.request().method() !== "DELETE") return route.fallback();
            removed.push(route.request().url());
            await route.fulfill({ json: {
                date: "2026-12-06", status: "Open", totals: { kcal: 500, proteinG: 40, carbsG: 60, fatG: 20, fibreG: null },
                entries: [
                    entry("0193a000-0000-7000-8000-0000000000e1", "Overnight oats", 350, at(8, 10)),
                    entry("0193a000-0000-7000-8000-0000000000e3", "Chicken wrap", 150, at(12, 30)),
                ],
            } });
        });
        await checkPage(page, "/food", info, async p => {
            const remove = p.getByRole("button", { name: "Remove Banana" });
            await expect(p.getByRole("button", { name: /^Banana/ })).toBeVisible();
            if (info.project.name === "phone") {
                // Touch has no hover: the bin waits off to the right until the card is swiped.
                await expect(remove).not.toBeInViewport();
                await remove.scrollIntoViewIfNeeded();
            } else {
                await p.getByRole("button", { name: /^Banana/ }).hover();
            }
            await expect(remove).toBeVisible();
            await remove.click();
            await expect.poll(() => removed.length).toBe(1);
            expect(removed[0]).toContain("0193a000-0000-7000-8000-0000000000e2");
            await expect(p.getByRole("button", { name: /^Banana/ })).toHaveCount(0);
        });
    });

    test("/food (timeline: add at an hour, through the plate)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockDay(page);
        const logged: { loggedAt?: string; items: { name?: string }[] }[] = [];
        await page.route(url => /\/api\/food\/days\/[\d-]+\/entries\/batch$/.test(url.pathname), async route => {
            logged.push(route.request().postDataJSON());
            await route.fulfill({ json: { entries: [], day: null } });
        });
        await checkPage(page, "/food", info, async p => {
            await p.getByRole("button", { name: "Add food at 13:00" }).click();
            const dialog = p.getByRole("dialog");
            // The time pill opens When: the kit calendar and the time.
            await dialog.getByRole("button", { name: /13:00.*change the day or time/ }).click();
            await expectTime(p.getByRole("dialog", { name: "When" }).getByLabel("Time"), "13:00");
            await p.getByRole("dialog", { name: "When" }).getByRole("button", { name: "Done" }).click();
            await dialog.getByRole("tab", { name: "Quick add" }).click();
            await dialog.getByRole("textbox", { name: /^Name/ }).fill("Club sandwich");
            await dialog.getByRole("textbox", { name: /^Energy/ }).fill("450");
            await dialog.getByRole("button", { name: "Add to plate" }).click();
            await expect(dialog.getByRole("textbox", { name: /^Name/ })).toHaveValue(""); // ready for the next food
            await dialog.getByRole("button", { name: /^Plate/ }).click();
            await expect(dialog).toContainText("Club sandwich");
            await expect(dialog.getByRole("button", { name: "Log 1 food · 450 kcal" })).toBeVisible();
        });
        await page.getByRole("dialog").getByRole("button", { name: "Log 1 food · 450 kcal" }).click();
        await expect.poll(() => logged.length).toBe(1);
        expect(logged[0].items[0].name).toBe("Club sandwich");
        expect(new Date(logged[0].loggedAt!).getHours()).toBe(13);
    });

    test("/food (timeline: a food's detail with its share of the day)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await mockDay(page);
        // The share of the day needs targets; the seed user has none.
        await page.route(url => url.pathname.endsWith("/api/food/targets"), route => (route.request().method() === "GET"
            ? route.fulfill({ json: { targets: { from: "2026-01-01", kcal: 2100, proteinG: 160, carbsG: 220, fatG: 70 } } })
            : route.fallback()));
        await checkPage(page, "/food", info, async p => {
            await p.getByRole("button", { name: /^Overnight oats/ }).click();
            const dialog = p.getByRole("dialog", { name: /Overnight oats/ });
            await expectTime(dialog.getByLabel("Eaten at"), "08:10");
            await expect(dialog.getByRole("definition").first()).toContainText("350");
            await expect(dialog).toContainText("Impact on targets");
        });
    });
});

test.describe("dashboard food card", () => {
    test("/dashboard (nutrition section)", async ({ page }, info) => {
        const off = info.project.name.endsWith("-all-off");
        await page.route(url => url.pathname.endsWith("/api/food/targets"), route => route.fulfill({
            json: { targets: { from: "2026-01-01", kcal: 2100, proteinG: 160, carbsG: 220, fatG: 70 } } }));
        await checkPage(page, "/dashboard", info, async p => {
            await expect(p.getByRole("heading", { name: "Nutrition", exact: true })).toHaveCount(off ? 0 : 1);
        });
    });

    // Nothing eaten, no targets: the empty cards stay away.
    test("/dashboard (nothing about food yet)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.route(url => url.pathname.endsWith("/api/food/targets"), route => route.fulfill({ json: { targets: null } }));
        await page.route(url => url.pathname.endsWith("/api/food/days"), route => route.fulfill({ json: [] }));
        await page.route(url => /\/api\/food\/days\/[\d-]+$/.test(url.pathname), route => route.fulfill({ json: {
            date: "2026-12-06", status: "Open", totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: null }, entries: [] } }));
        await page.route(url => url.pathname.endsWith("/api/food/energy-balance"), route => route.fulfill({ json: { balance: { missing: ["height"], weeks: [] } } }));
        await page.route(url => url.pathname.endsWith("/api/food/expenditure"), route => route.fulfill({ json: { expenditure: {
            kcal: null, quality: "Formula", reason: null, formulaKcal: null, weeks: [], missing: ["height"] } } }));
        await checkPage(page, "/dashboard", info, async p => {
            await expect(p.getByRole("heading", { name: "Training", exact: true })).toBeVisible();
            await expect(p.getByRole("heading", { name: "Nutrition", exact: true })).toHaveCount(0);
        });
    });
});

// #121: setting targets. Targets live on the seed user for good, so these answer /api/food/targets themselves:
// none until the test saves, then the saved ones.
test.describe("setting targets", () => {
    const saved = { from: "2026-12-08", kcal: 2400, proteinG: 150, carbsG: 250, fatG: 80 };

    async function mockTargets(page: Page) {
        let current: typeof saved | null = null;
        const put: unknown[] = [];
        await page.route(url => url.pathname.endsWith("/api/food/targets"), route => {
            if (route.request().method() === "PUT") {
                put.push(route.request().postDataJSON());
                current = saved;
                return route.fulfill({ json: saved });
            }
            return route.fulfill({ json: { targets: current } });
        });
        return put;
    }

    async function fillTargets(page: Page) {
        const dialog = page.getByRole("dialog", { name: "Daily targets" });
        await dialog.getByRole("textbox", { name: /^Calories/ }).fill("2400");
        await dialog.getByRole("textbox", { name: /^Protein/ }).fill("150");
        await dialog.getByRole("textbox", { name: /^Carbs/ }).fill("250");
        await dialog.getByRole("textbox", { name: /^Fat/ }).fill("80");
        await dialog.getByRole("button", { name: "Save targets" }).click();
        await expect(dialog).toHaveCount(0);
    }

    test("/food (targets saved on a past day show on today)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        const put = await mockTargets(page);
        const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString("sv-SE");
        await page.goto(`/food?date=${yesterday}`);

        // Targets by hand are in the header's ⋯ menu.
        const bars = page.getByRole("region", { name: "Day total" });
        await openFoodMenuItem(page, "Set targets by hand");
        await fillTargets(page);

        // Saved from today on: the page goes to today, where they show, and says so.
        expect(put[0]).toMatchObject({ kcal: 2400, from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
        await expect(page).toHaveURL(/\/food$/);
        await expect(page.getByRole("status").filter({ hasText: "New targets from today; earlier days keep theirs." })).toBeVisible();
        await expect(bars).toContainText("/ 2,400");
        await expect(bars).not.toContainText("No targets for this day");
    });

    test("/food (the week strip follows new targets)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        await mockTargets(page);
        let stripLoads = 0;
        await page.route(url => url.pathname.endsWith("/api/food/days"), route => { stripLoads++; return route.fallback(); });
        await page.goto("/food");
        // The first load can be slow while the whole suite runs in parallel.
        await expect.poll(() => stripLoads, { timeout: 15_000 }).toBeGreaterThan(0);
        const before = stripLoads;

        await openFoodMenuItem(page, "Set targets by hand");
        await fillTargets(page);
        await expect.poll(() => stripLoads, { timeout: 15_000 }).toBeGreaterThan(before);
    });

    test("/food?targets=set (a link that opens the targets dialog)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        await mockTargets(page);
        await page.goto("/food?targets=set");

        await expect(page.getByRole("dialog", { name: "Daily targets" })).toBeVisible();
        // The query is dropped, so a reload or Back doesn't open it again.
        await expect(page).toHaveURL(/\/food$/);
    });

    test("/food (week rings fit side by side)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.goto("/food");
        await expect(page.locator(".food-week-ring")).toHaveCount(7, { timeout: 15_000 });
        // On a phone the strip folds away once the log scrolls, and the log scrolls to now when today has entries (other
        // tests log some for the same user): measure it unfolded, at the top.
        await page.locator(".app-main").evaluate(m => m.scrollTo({ top: 0 }));
        await expect(page.locator(".food-top")).not.toHaveClass(/is-folded/);
        await expect.poll(() => page.locator(".food-week-day").evaluateAll(els => Math.min(...els.map(e => e.getBoundingClientRect().width))))
            .toBeGreaterThan(0);
        const rings = await page.locator(".food-week-ring").evaluateAll(els => els.map(e => e.getBoundingClientRect()).map(r => ({ left: r.left, right: r.right })));
        const days = await page.locator(".food-week-day").evaluateAll(els => els.map(e => e.getBoundingClientRect()).map(r => ({ width: r.width, height: r.height })));
        for (let i = 1; i < rings.length; i++) expect(rings[i].left, `ring ${i} overlaps ring ${i - 1}`).toBeGreaterThanOrEqual(rings[i - 1].right);
        for (const d of days) expect(Math.min(d.width, d.height)).toBeGreaterThanOrEqual(24);
    });
});

// #122: the targets dialog shows what Bloom suggests (the expenditure moved by your goal, the check-in's macros, for the
// latest weigh-in or else your profile weight). Expenditure, weigh-ins and targets are answered here.
test.describe("suggested targets", () => {
    const one = (page: Page, path: string, json: unknown) =>
        page.route(url => url.pathname.endsWith(path), route => route.request().method() === "GET" ? route.fulfill({ json }) : route.fallback());
    const expenditure = { kcal: 2584, quality: "Medium", reason: null, formulaKcal: 2500, weeks: [] };
    const weighIn = [{ date: "2026-12-01", weightKg: 80, bodyFatPct: null, source: "Manual" }];

    async function openDialog(page: Page) {
        await page.goto("/food");
        await openFoodMenuItem(page, "Set targets by hand");
        return page.getByRole("dialog", { name: "Daily targets" });
    }
    const field = (dialog: ReturnType<Page["getByRole"]>, name: string) => dialog.getByRole("textbox", { name: new RegExp(`^${name}`) });

    test.beforeEach(async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        await one(page, "/api/food/targets", { targets: null });
    });

    test("/food (targets: use what Bloom suggests)", async ({ page }) => {
        await one(page, "/api/food/expenditure", { expenditure });
        await one(page, "/api/body", weighIn);
        const dialog = await openDialog(page);
        const suggests = dialog.getByRole("region", { name: "Bloom suggests" });
        await expect(suggests).toContainText("2,580 kcal");
        await expect(suggests).toContainText("Protein130 gFat70 gCarbs360 g");
        await suggests.getByRole("button", { name: "Use these" }).click();

        await expect(field(dialog, "Calories")).toHaveValue("2580");
        await expect(field(dialog, "Protein")).toHaveValue("130");
        await expect(field(dialog, "Carbs")).toHaveValue("360");
        await expect(field(dialog, "Fat")).toHaveValue("70");
        // Filled in: nothing left to offer.
        await expect(suggests.getByText("In use")).toBeVisible();
        await expect(dialog.getByRole("button", { name: /Use these|Fill in macros/ })).toHaveCount(0);
    });

    test("/food (targets: fill in macros for typed calories)", async ({ page }) => {
        await one(page, "/api/food/expenditure", { expenditure });
        await one(page, "/api/body", weighIn);
        const dialog = await openDialog(page);
        await field(dialog, "Calories").fill("2000");
        await dialog.getByRole("button", { name: "Fill in macros for 2,000 kcal" }).click();

        await expect(field(dialog, "Calories")).toHaveValue("2000");
        await expect(field(dialog, "Protein")).toHaveValue("130");
        await expect(field(dialog, "Carbs")).toHaveValue("245");
        await expect(field(dialog, "Fat")).toHaveValue("55");
    });

    test("/food (targets: no weigh-in, the profile weight is used)", async ({ page }) => {
        await one(page, "/api/food/expenditure", { expenditure });
        await one(page, "/api/body", []);
        const dialog = await openDialog(page);
        // The seeded user weighs 80 kg in their profile: the same numbers as with that weigh-in.
        await expect(dialog.getByRole("region", { name: "Bloom suggests" })).toContainText("Protein130 gFat70 gCarbs360 g");
    });

    test("/food (targets: expenditure estimate off, nothing to suggest)", async ({ page }) => {
        await one(page, "/api/food/expenditure", { expenditure: null });
        await one(page, "/api/body", weighIn);
        const dialog = await openDialog(page);
        await expect(dialog.getByRole("region", { name: "Bloom suggests" })).toHaveCount(0);
        await expect(dialog.getByText("macro calculator")).toBeVisible();
        // Typed calories still get their macros.
        await field(dialog, "Calories").fill("2000");
        await expect(dialog.getByRole("button", { name: "Fill in macros for 2,000 kcal" })).toBeVisible();
    });
});

test.describe("food page actions", () => {
    test("/food (no targets, dark)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        await page.addInitScript(() => localStorage.setItem("theme", "dark"));
        await page.route(url => url.pathname.endsWith("/api/food/targets"), route => route.fulfill({ json: { targets: null } }));
        // checkPage runs axe: the primary-coloured actions must keep AA contrast in dark mode too.
        await checkPage(page, "/food", info, async p => {
            await expect(p.locator("html")).toHaveClass(/dark/);
            await expect(p.getByRole("region", { name: "Day total" })).toBeVisible();
        });
    });

    test("/food (small phone: title and amounts on one line)", async ({ page }, info) => {
        test.skip(info.project.name !== "phone-small", "the narrowest phone");
        const entry = { id: "0193a000-0000-7000-8000-0000000000f1", clientId: null, name: "Skyr with a fairly long name", brand: null,
            foodId: null, grams: null, servingName: null, servingCount: null, imported: false, loggedAt: new Date().toISOString(),
            nutrients: { kcal: 150, proteinG: 18, carbsG: 12, fatG: 3, fibreG: null }, per100G: null };
        await page.route(url => /\/api\/food\/days\/\d{4}-\d{2}-\d{2}$/.test(url.pathname), route => route.fulfill({ json: {
            date: "2026-12-08", status: "Open", totals: entry.nutrients, entries: [entry] } }));
        await page.goto("/food");

        const oneLine = async (el: ReturnType<Page["locator"]>) => {
            await expect(el).toBeVisible();
            const { height, lineHeight } = await el.evaluate(e => ({ height: e.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(e).lineHeight) }));
            expect(height).toBeLessThan(lineHeight * 1.5);
        };
        await oneLine(page.getByRole("heading", { name: "Food log" }));
        await oneLine(page.locator(".food-entry-amount").first());
        await expect(page.locator(".food-entry-amount").first()).toContainText("Quick add");
    });
});

// Nutrients step 3: every nutrient of the day or of its week, partial where only some foods know it.
test.describe("nutrient breakdown", () => {
    test("/food (nutrients: day and week)", async ({ page }, info) => {
        test.skip(info.project.name.endsWith("-all-off"), "nutrition is off for this user");
        const n = (kcal: number, other: Record<string, number>) => ({ kcal, proteinG: 20, carbsG: 60, fatG: 10, fibreG: 6, other });
        await page.route(url => /\/api\/food\/days\/\d{4}-\d{2}-\d{2}$/.test(url.pathname), route => route.fulfill({ json: {
            date: "2026-12-10", status: "Complete", entries: [],
            totals: n(1200, { iron: 8, b1_thiamine: 0.91, sodium: 900 }),
            coverage: { fibre: 1, iron: 0.3, b1_thiamine: 0.3, sodium: 0.95 },
        } }));
        await page.route(url => url.pathname.endsWith("/api/food/nutrients/summary"), route => route.fulfill({ json: {
            from: "2026-12-07", to: "2026-12-13", loggedDays: 3, average: n(1800, { sodium: 2100 }), coverage: { fibre: 1, sodium: 1 },
        } }));
        await checkPage(page, "/food", info, async p => {
            await p.getByRole("button", { name: "Nutrients", exact: true }).click();
            const dialog = p.getByRole("dialog", { name: "Nutrients" });
            // By the name at the start of the row: a partial row's name also holds "partial".
            const row = (name: string) => dialog.locator(".food-nutrients-row").filter({ has: p.locator(".food-nutrients-name", { hasText: new RegExp(`^${name}(?:partial|$)`) }) });
            // The reference values are the targets until you set your own: iron has a goal, sodium a limit.
            await expect(row("Iron")).toContainText(/8 \/ \d+ mg/);
            await expect(row("Iron")).toContainText("partial");
            await expect(row("Fibre")).toContainText("6 / 25 g");
            await expect(row("Sodium")).not.toContainText("partial");
            await expect(row("Zinc")).toContainText("—");
            await expect(row("Net carbs")).toContainText("54 g");
            await dialog.getByRole("radio", { name: "Week" }).click();
            await expect(dialog).toContainText("Average of 3 logged days");
            await expect(row("Sodium")).toContainText("2,100 / max 2,000 mg");
            await expect(row("Iron")).toContainText("—");
            await expect(row("Energy")).toContainText("No target"); // no targets set in this test
            // Escape closes the sheet and stays on the page (popups add no history entries, so Back leaves the page).
            await p.keyboard.press("Escape");
            await expect(dialog).toBeHidden();
            await expect(p).toHaveURL(/\/food$/);
        });
    });
});

// Nutrients step 4: your own goal or limit per nutrient, on top of the reference values, from today on.
test.describe("nutrient targets", () => {
    const targets = (vitaminC: { min: number | null; source: string }) => ({ targets: {
        date: "2026-12-10", sexMissing: false, hasCalorieTargets: true, nutrients: [
            { key: "fibre", min: 25, max: null, source: "Reference", basis: "EFSA AI", referenceMin: 25, referenceMax: null },
            { key: "vitamin_c", min: vitaminC.min, max: 2000, source: vitaminC.source, basis: vitaminC.source === "Custom" ? "Your own" : "EFSA PRI, men; limit US UL",
              referenceMin: 110, referenceMax: 2000 },
            { key: "sodium", min: null, max: 2000, source: "Reference", basis: "EFSA safe and adequate intake", referenceMin: null, referenceMax: 2000 },
        ] } });

    test("/food (nutrient targets: edit and save)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        const put: unknown[] = [];
        let saved = false;
        await page.route(url => url.pathname.endsWith("/api/food/nutrient-targets"), route => {
            if (route.request().method() === "PUT") {
                put.push(route.request().postDataJSON());
                saved = true;
                return route.fulfill({ json: targets({ min: 200, source: "Custom" }) });
            }
            return route.fulfill({ json: saved ? targets({ min: 200, source: "Custom" }) : targets({ min: 110, source: "Reference" }) });
        });
        await page.goto("/food");
        await page.getByRole("button", { name: "Nutrients", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Nutrients" });
        const row = (name: string) => dialog.locator(".food-nutrients-row").filter({ has: page.locator(".food-nutrients-name", { hasText: new RegExp(`^${name}(?:partial|$)`) }) });
        await expect(row("Vitamin C")).toContainText("/ 110 mg");

        await dialog.getByRole("button", { name: "Edit targets" }).click();
        const editor = page.getByRole("dialog", { name: "Nutrient targets" });
        const goal = editor.getByRole("textbox", { name: "Vitamin C goal, mg" });
        await expect(goal).toHaveValue("110");
        // A goal above the limit is refused before anything is sent.
        await goal.fill("2500");
        await editor.getByRole("button", { name: "Save targets" }).click();
        await expect(editor.getByRole("alert")).toBeVisible();
        expect(put).toHaveLength(0);

        await goal.fill("200");
        await editor.getByRole("button", { name: "Save targets" }).click();
        await expect.poll(() => put.length).toBe(1);
        // Only what differs from the reference is sent.
        expect(put[0]).toMatchObject({ nutrients: [{ key: "vitamin_c", min: 200, max: 2000 }] });
        await expect(row("Vitamin C")).toContainText("/ 200 mg");
    });
});

// Nutrients step 5: barcodes on your own foods. Typed (or scanned) on a new food; one already on another food can be moved.
test.describe("food barcodes", () => {
    test("/food (a new food with a barcode, moved from another food)", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop" && info.project.name !== "phone", "one interaction run per form factor");
        const posts: Record<string, unknown>[] = [];
        await page.route(url => url.pathname.endsWith("/api/food/foods"), route => {
            if (route.request().method() === "GET") return route.fulfill({ json: [] });
            const body = route.request().postDataJSON() as Record<string, unknown>;
            posts.push(body);
            if (!body.moveBarcodes) return route.fulfill({ status: 409, json: { failure: true, error: "5449000000996 is already on Cola zero." } });
            return route.fulfill({ status: 201, json: { id: "0193a000-0000-7000-8000-0000000000b1", name: body.name, brand: null, per100G: body.per100G,
                servings: [], source: "Manual", externalId: null, recipe: null, icon: null, barcodes: ["5449000000996"] } });
        });
        await page.goto("/food");
        await page.getByRole("button", { name: "Search for a food" }).click();
        await page.getByRole("tab", { name: "Library" }).click();
        await page.getByRole("button", { name: "New food" }).first().click();
        await page.getByLabel("Food name").fill("Cola, own label");
        const barcode = page.getByLabel("Barcode", { exact: true });
        await barcode.fill("5449000000996");
        await barcode.press("Enter");
        await expect(page.getByRole("list", { name: "Barcodes" })).toContainText("5449000000996");
        // Not a barcode: refused on Next.
        await barcode.fill("12ab");
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await expect(page.getByRole("alert")).toContainText("6 to 14 digits");
        await barcode.fill("");
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await page.getByRole("radio", { name: "100 g" }).click();
        await page.getByRole("button", { name: "Next", exact: true }).click();
        for (const [label, value] of [["Calories", "1"], ["Protein", "0"], ["Fat", "0"], ["Carbs", "0"]]) await page.getByLabel(label, { exact: true }).fill(value);
        await page.getByRole("button", { name: "Add food", exact: true }).click();

        await expect(page.getByRole("alert")).toContainText("already on Cola zero");
        await page.getByRole("button", { name: "Move the barcode to this food" }).click();
        await expect.poll(() => posts.length).toBe(2);
        expect(posts[1]).toMatchObject({ barcodes: ["5449000000996"], moveBarcodes: true });
        await expect(page.locator(".food-step-name")).toContainText("Cola, own label");
    });
});
