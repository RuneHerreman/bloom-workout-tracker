import { defineConfig, devices } from "@playwright/test";

/**
 * Layout + accessibility suite. Runs the real stack:
 *   - Bloom.Main (Development: migrates and seeds the dev user + real training history) against a
 *     throwaway Postgres (`npm run e2e:db` starts one on 127.0.0.1:5433; CI uses a service container)
 *   - the Vite dev server on :5174 so it never clashes with a dev server you already have on :5173
 *
 * One project per viewport band of src/utils/breakpoints.ts, so every media query is exercised.
 */
const CI = !!process.env.CI;
// Not 5080: that is where a local Docker stack of Bloom listens, and the suite reuses a running server.
export const API_URL = process.env.E2E_API_URL ?? "http://localhost:5180";
export const APP_URL = process.env.E2E_APP_URL ?? "http://localhost:5174";
const DB = process.env.E2E_DB_CONNECTION
    ?? "Host=localhost;Port=5433;Database=bloom_e2e;Username={username};Password={password}";

const touch = { isMobile: true, hasTouch: true };
// The screen too: Bloom picks its display size from it (utils/displaySize.ts), and Desktop Chrome brings a 1080p one.
const size = (width: number, height: number) => ({ viewport: { width, height }, screen: { width, height } });
const ALL_OFF = "e2e/.auth/all-off.json";

export default defineConfig({
    testDir: "./e2e",
    outputDir: "./e2e/.results",
    fullyParallel: true,
    forbidOnly: CI,
    retries: CI ? 1 : 0,
    workers: CI ? 2 : undefined,
    // CI runs the suite in parts (--shard) and merges their blob reports into one HTML report.
    reporter: CI ? [["github"], ["blob", { outputDir: "blob-report" }]] : [["list"], ["html", { open: "never", outputFolder: "e2e/.report" }]],
    globalSetup: "./e2e/global-setup.ts",
    // Vite compiles a page on its first visit, which takes longer than the default 5 s with every worker busy.
    expect: { timeout: 15_000 },
    use: {
        baseURL: APP_URL,
        storageState: "e2e/.auth/user.json",
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
        reducedMotion: "reduce",
        colorScheme: "light",
    },
    projects: [
        //                                              band (max-width) it falls in
        { name: "phone-small",      use: { ...devices["Desktop Chrome"], ...touch, ...size(320,  640) } },  // xs ≤480
        { name: "phone",            use: { ...devices["Desktop Chrome"], ...touch, ...size(390,  844) } },  // xs ≤480
        { name: "phone-landscape",  use: { ...devices["Desktop Chrome"], ...touch, ...size(600,  390) } },  // sm ≤640
        { name: "tablet",           use: { ...devices["Desktop Chrome"], ...touch, ...size(768,  1024) } }, // md ≤768
        { name: "tablet-landscape", use: { ...devices["Desktop Chrome"], ...touch, ...size(1024, 768) } },  // lg ≤1024
        { name: "laptop",           use: { ...devices["Desktop Chrome"], ...size(1280, 800) } },            // xl ≤1300
        { name: "desktop",          use: { ...devices["Desktop Chrome"], ...size(1440, 900) } },            // 2xl ≤1500
        { name: "wide",             use: { ...devices["Desktop Chrome"], ...size(1920, 1080) } },           // base styles
        // Every feature turned off (e2e/global-setup.ts): no page may break when modules are off. A phone
        // and a desktop width cover the sidebar and bottom-nav layouts without doubling the whole suite.
        { name: "phone-all-off",    use: { ...devices["Desktop Chrome"], ...touch, ...size(390,  844), storageState: ALL_OFF } },
        { name: "desktop-all-off",  use: { ...devices["Desktop Chrome"], ...size(1440, 900), storageState: ALL_OFF } },
    ],
    webServer: [
        {
            name: "api",
            command: "dotnet run --project ../../src/Bloom.Main --no-launch-profile",
            url: `${API_URL}/health`,
            reuseExistingServer: !CI,
            timeout: 240_000,
            stdout: "ignore",
            env: {
                ASPNETCORE_ENVIRONMENT: "Development",
                ASPNETCORE_URLS: API_URL,
                Database__Provider: "PostgreSQL",
                Database__ConnectionString: DB,
                Database__Username: process.env.E2E_DB_USER ?? "bloom_e2e",
                Database__Password: process.env.E2E_DB_PASSWORD ?? "bloom_e2e",
                Jwt__Issuer: "bloom",
                Jwt__Audience: "bloom-client",
                Jwt__Key: "e2e-only-key-not-used-anywhere-else-32+",
                Jwt__ExpiryMinutes: "60",
                OpenFoodFacts__Enabled: "false",   // no live calls; the food search tests answer /api/food/search themselves
                OpenMeteo__Enabled: "false",       // no live weather calls
                GenericFoods__Seed: "false",       // no USDA downloads
                Seed__RecentDays: "false",         // the seeded user keeps its old pages: no recent heart rate, sleep or food
            },
        },
        {
            name: "web",
            command: "npm run dev -- --port 5174 --strictPort",
            url: APP_URL,
            reuseExistingServer: !CI,
            timeout: 120_000,
            env: { VITE_API_BASE_URL: `${API_URL}/api/` },
        },
    ],
});
