// Route chunks and the data most pages need, loaded ahead of time.
//
// Without this, the first visit to a page waits for its JS chunk, then renders,
// then starts fetching — and because router navigations run in a transition,
// the old page (and the sidebar's active item) stays put until the chunk
// arrives. Warming both up after sign-in makes most navigations instant.

import { getMe } from "./features/auth/api.ts";
import { getLogs } from "./features/logbook/api.ts";
import { getTemplates } from "./features/templates/api.ts";
import { searchExercises } from "./features/exercises/api.ts";
import { prefetchOverview } from "./features/insights/useOverview.ts";

export const routeLoaders = {
    "/dashboard":   () => import("./features/dashboard/DashboardPage.tsx"),
    "/logbook":     () => import("./features/logbook/LogbookPage.tsx"),
    "/food":        () => import("./features/food/FoodPage.tsx"),
    "/templates":   () => import("./features/templates/TemplatePage.tsx"),
    "/races":       () => import("./features/races/RacesPage.tsx"),
    "/races/one":   () => import("./features/races/RacePage.tsx"),
    "/programs":    () => import("./features/programs/ProgramsPage.tsx"),
    "/insights":    () => import("./features/insights/InsightsIndexPage.tsx"),
    "/insights/metric": () => import("./features/insights/MetricRoute.tsx"),
    "/review/week": () => import("./features/review/ReviewPage.tsx"),
    "/year":        () => import("./features/year/YearInReviewPage.tsx"),
    "/leaderboard": () => import("./features/leaderboard/LeaderboardPage.tsx"),
    "/profile":     () => import("./features/profile/ProfilePage.tsx"),
    "/docs/import": () => import("./features/docs/ImportDocsPage.tsx"),
    "/docs/api":   () => import("./features/docs/ApiDocsPage.tsx"),
    "/methods":     () => import("./features/methods/MethodsPage.tsx"),
    "/import":      () => import("./features/import/ImportPage.tsx"),
    "/insights/routes": () => import("./features/routes/RouteExplorerPage.tsx"),
    "/logbook/inbox": () => import("./features/activity-inbox/ActivityInboxPage.tsx"),
    "/activities":  () => import("./features/activity/ActivityPage.tsx"),
    "/tools/macro-calculator": () => import("./features/tool-pages/macros/MacroPage.tsx"),
    "/tools/one-rep-max":      () => import("./features/tool-pages/1-RM/1RmPage.tsx"),
    "/tools/cardio-fuel":      () => import("./features/cardio-fuel/CardioFuelPage.tsx"),
} as const;

export type RoutePath = keyof typeof routeLoaders;

const started = new Set<string>();

/** Starts downloading a page's chunk (idempotent; the browser caches the module). */
export function prefetchRoute(path: string): void {
    if (started.has(path) || !(path in routeLoaders)) return;
    started.add(path);
    routeLoaders[path as RoutePath]().catch(() => started.delete(path));
}

/**
 * The chunk of the page the app opens on, right away: otherwise it only starts once the session check is done and the
 * layout rendered, a third trip in a row on a slow connection. "/insights/weight" is the metric route, "/logbook/123" the logbook.
 */
export function prefetchOpeningRoute(pathname: string): void {
    if (pathname.startsWith("/insights/") && !pathname.startsWith("/insights/routes")) { prefetchRoute("/insights/metric"); return; }
    const match = (Object.keys(routeLoaders) as RoutePath[])
        .filter(p => pathname === p || pathname.startsWith(`${p}/`))
        .sort((a, b) => b.length - a.length)[0];
    if (match) prefetchRoute(match);
}

/** Data shared by most pages; each call fills that module's promise cache. */
export function prefetchCoreData(): void {
    const quiet = (p: Promise<unknown>) => { p.catch(() => {}); };
    quiet(getMe());
    quiet(getLogs());
    quiet(searchExercises());
    quiet(getTemplates());
}

/** Warm everything once the browser is idle so it never competes with the current page. */
export function prefetchAppInBackground(): void {
    const run = () => {
        prefetchCoreData();
        (Object.keys(routeLoaders) as RoutePath[]).forEach(prefetchRoute);
        prefetchOverview().catch(() => {});
    };
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(run, { timeout: 2000 });
    else setTimeout(run, 300);
}
