import { LayoutDashboard, LayoutTemplate, BookOpen, Calculator, Dumbbell, TrendingUp, CalendarCheck, Trophy, Apple, Target, type LucideIcon } from "lucide-react";
import type { Module } from "../context/PreferencesContext.tsx";

export interface NavPage {
    to: string;
    label: string;
    /** Shorter label where space is tight (the phone's More sheet). */
    short?: string;
    icon: LucideIcon;
    /** Hidden when this module is switched off. */
    module?: Module;
}

export interface NavGroup {
    /** Shown as a section title in the sidebar; the first group has none. */
    title?: string;
    pages: NavPage[];
}

/**
 * Every page in the app's navigation, grouped so each part of Bloom has a home: the sidebar shows the groups
 * with their titles, the phone's More sheet the same groups minus what the tab bar already has.
 */
export const NAV_GROUPS: NavGroup[] = [
    { pages: [{ to: "/dashboard", label: "Dashboard", short: "Home", icon: LayoutDashboard }] },
    {
        title: "Training",
        pages: [
            { to: "/logbook", label: "Logbook", icon: BookOpen },
            { to: "/templates", label: "Templates", icon: LayoutTemplate },
        ],
    },
    {
        title: "Nutrition",
        pages: [
            { to: "/food", label: "Food", icon: Apple, module: "nutrition" },
            { to: "/tools/macro-calculator", label: "Macro calculator", short: "Macros", icon: Calculator },
        ],
    },
    {
        title: "Progress",
        pages: [
            { to: "/insights", label: "Insights", icon: TrendingUp },
            { to: "/review/week", label: "Weekly review", icon: CalendarCheck },
            { to: "/goals", label: "Goals", icon: Target, module: "goals" },
            { to: "/leaderboard", label: "Leaderboard", icon: Trophy, module: "leaderboard" },
        ],
    },
    {
        title: "Tools",
        pages: [{ to: "/tools/one-rep-max", label: "1RM calculator", short: "1RM", icon: Dumbbell }],
    },
];

/** The groups with the pages whose module is on; a group left empty disappears. */
export function visibleGroups(isOn: (module: Module) => boolean, skip: string[] = []): NavGroup[] {
    return NAV_GROUPS
        .map(g => ({ ...g, pages: g.pages.filter(p => (!p.module || isOn(p.module)) && !skip.includes(p.to)) }))
        .filter(g => g.pages.length > 0);
}
