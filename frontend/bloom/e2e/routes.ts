/** Every page in App.tsx. Add a route here when you add a page; layout.spec.ts covers it at every viewport. */
export const publicRoutes = ["/", "/login", "/signup"] as const;

export const appRoutes = [
    "/dashboard",
    "/templates",
    "/logbook",
    "/food",
    "/insights",
    "/insights/routes",
    "/review/week",
    "/year/2025",
    "/goals",
    "/leaderboard",
    "/profile",
    "/profile/body",
    "/profile/zones",
    "/profile/apps",
    "/profile/tokens",
    "/profile/features",
    "/profile/feedback",
    "/profile/privacy",
    "/profile/training",
    "/profile/data",
    "/import",
    "/docs/import",
    "/methods",
    "/tools/one-rep-max",
    "/tools/macro-calculator",
    // No such workout: the page shows its "no route" state. The page with data is covered in layout.spec.ts.
    "/activities/00000000-0000-4000-8000-000000000000",
] as const;
