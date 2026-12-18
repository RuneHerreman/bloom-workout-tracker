import { LayoutDashboard, LayoutTemplate, BookOpen, Calculator, Dumbbell, TrendingUp, CalendarCheck, Trophy, Utensils, type Icon as IconComponent } from "./icons/index.tsx";
import type { Module } from "../context/PreferencesContext.tsx";
import {t} from "../i18n/index.ts";

export interface NavPage {
    to: string;
    label: string;
    /** Shorter label where space is tight (the phone's More sheet). */
    short?: string;
    icon: IconComponent;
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
    { pages: [{ to: "/dashboard", label: t("Dashboard"), short: t("Home"), icon: LayoutDashboard }] },
    {
        title: t("Training"),
        pages: [
            { to: "/logbook", label: t("Logbook"), icon: BookOpen },
            { to: "/templates", label: t("Templates"), icon: LayoutTemplate },
        ],
    },
    {
        title: t("Nutrition"),
        pages: [
            { to: "/food", label: t("Food"), icon: Utensils, module: "nutrition" },
            { to: "/tools/macro-calculator", label: t("Macro calculator"), short: t("Macros"), icon: Calculator },
        ],
    },
    {
        title: t("Progress"),
        pages: [
            { to: "/insights", label: t("Insights"), icon: TrendingUp },
            { to: "/review/week", label: t("Weekly review"), icon: CalendarCheck },
            { to: "/leaderboard", label: t("Leaderboard"), icon: Trophy, module: "leaderboard" },
        ],
    },
    {
        title: t("Tools"),
        pages: [{ to: "/tools/one-rep-max", label: "1RM calculator", short: "1RM", icon: Dumbbell }],
    },
];

/** The groups with the pages whose module is on; a group left empty disappears. */
export function visibleGroups(isOn: (module: Module) => boolean, skip: string[] = []): NavGroup[] {
    return NAV_GROUPS
        .map(g => ({ ...g, pages: g.pages.filter(p => (!p.module || isOn(p.module)) && !skip.includes(p.to)) }))
        .filter(g => g.pages.length > 0);
}
