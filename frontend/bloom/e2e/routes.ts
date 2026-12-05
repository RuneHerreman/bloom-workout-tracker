/** Every page in App.tsx. Add a route here when you add a page; layout.spec.ts covers it at every viewport. */
export const publicRoutes = ["/", "/login", "/signup"] as const;

export const appRoutes = [
    "/dashboard",
    "/templates",
    "/logbook",
    "/food",
    "/insights",
    "/review/week",
    "/year/2025",
    "/leaderboard",
    "/profile",
    "/profile/body",
    "/profile/apps",
    "/profile/tokens",
    "/profile/features",
    "/profile/feedback",
    "/profile/privacy",
    "/profile/training",
    "/profile/data",
    "/import",
    "/docs/import",
    "/tools/one-rep-max",
    "/tools/macro-calculator",
] as const;
