import { FinishFlag, LayoutDashboard, LayoutTemplate, BookOpen, Calculator, TrendingUp, CalendarCheck, Utensils, type Icon as IconComponent } from "./icons/index.tsx";
import type { Preferences } from "../features/settings/types.ts";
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
    /** Shown as a section title; the dashboard stands alone without one. */
    title?: string;
    pages: NavPage[];
}

export const cardioFuelOn = (p: Preferences) => p.modules.cardio && p.modules.nutrition && p.feedback.cardioFuel;

/**
 * Every page in the app's navigation, grouped by what you do there (log and plan, or look at the numbers): the sidebar shows the groups
 * with their titles, the phone's More sheet the same groups minus what the tab bar already has.
 */
export const NAV_GROUPS: NavGroup[] = [
    { pages: [{ to: "/dashboard", label: t("Dashboard"), short: t("Home"), icon: LayoutDashboard }] },
    {
        title: t("Log & plan"),
        pages: [
            { to: "/logbook", label: t("Logbook"), icon: BookOpen },
            { to: "/templates", label: t("Templates"), icon: LayoutTemplate },
            { to: "/food", label: t("Food"), icon: Utensils, module: "nutrition" },
            { to: "/races", label: t("Races"), icon: FinishFlag, module: "cardio" },
        ],
    },
    {
        title: t("Progress"),
        pages: [
            { to: "/insights", label: t("Insights"), icon: TrendingUp },
            { to: "/review", label: t("Review"), icon: CalendarCheck },
            { to: "/calculators", label: t("Calculators"), icon: Calculator },
        ],
    },
];

/** The groups with the pages whose module is on; a group left empty disappears. */
export function visibleGroups(preferences: Preferences, skip: string[] = []): NavGroup[] {
    return NAV_GROUPS
        .map(g => ({ ...g, pages: g.pages.filter(p => (!p.module || preferences.modules[p.module]) && !skip.includes(p.to)) }))
        .filter(g => g.pages.length > 0);
}
