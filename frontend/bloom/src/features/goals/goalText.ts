import type { GoalData, GoalKind } from "./api.ts";
import { locale } from "../../i18n/index.ts";
import {t, tn} from "../../i18n/index.ts";

// Goals in words: pure, so every line is tested (goalText.test.ts).

const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
const periods = (n: number, kind: GoalKind) => kind === "Frequency"
    ? tn(n, "{count} week", "{count} weeks", num(n))
    : tn(n, "{count} month", "{count} months", num(n));

/** 3000 → "50:00", 3725 → "1:02:05". */
export function formatTime(seconds: number): string {
    const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    const two = (v: number) => String(v).padStart(2, "0");
    return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** "50:00", "1:02:05", or plain minutes ("50"). Null when it isn't a time. */
export function parseTime(text: string): number | null {
    const parts = text.trim().split(":");
    if (parts.length > 3 || !parts.every(p => /^\d{1,3}$/.test(p))) return null;
    const n = parts.map(Number);
    if (n.slice(1).some(v => v > 59)) return null;
    const seconds = n.length === 1 ? n[0] * 60 : n.reduce((total, v) => total * 60 + v, 0);
    return seconds > 0 ? seconds : null;
}

/** Accepts "72.5" and "72,5". Null when it isn't a positive number. */
export function parseNumber(text: string): number | null {
    const entry = text.trim().replace(",", ".");
    return /^\d+(\.\d+)?$/.test(entry) && Number(entry) > 0 ? Number(entry) : null;
}

export function formatValue(kind: GoalKind, v: number): string {
    switch (kind) {
        case "BodyFat": return `${num(v)}%`;
        case "CardioTime": return formatTime(v);
        case "Frequency": return tn(v, "{count} session", "{count} sessions");
        case "Distance": return `${num(v)} km`;
        default: return `${num(v)} kg`;
    }
}

/** "12 May", or with the year when it isn't this year. */
export function formatGoalDate(date: string, now = new Date()): string {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: "numeric", month: "short", ...(y !== now.getFullYear() ? { year: "numeric" } : {}) });
}

export const isBody = (kind: GoalKind) => kind === "BodyWeight" || kind === "BodyFat";
export const isPeriodic = (kind: GoalKind) => kind === "Frequency" || kind === "Distance";
export const periodWord = (kind: GoalKind) => (kind === "Frequency" ? t("week") : t("month"));

/** "Squat 140 kg × 5", "Outdoor Run 10 km in 50:00", "3 sessions a week for 4 weeks". `name`: of its exercise. */
export function goalTitle(g: GoalData, name = t("Exercise")): string {
    const value = formatValue(g.kind, g.target);
    const repeat = g.periods && g.periods > 1 ? t(" for {periods}", { periods: periods(g.periods, g.kind) }) : "";
    switch (g.kind) {
        case "BodyWeight": return t("Body weight {value}", { value });
        case "BodyFat": return t("Body fat {value}", { value });
        case "Lift": return `${name} ${value}${g.reps == null ? t(" (estimated 1RM)") : g.reps > 1 ? ` × ${g.reps}` : ""}`;
        case "CardioTime": return t("{name} {value} km in {value2}", { name, value: num(g.distanceKm ?? 0), value2: value });
        case "Frequency": return t("{value} a week{repeat}", { value, repeat });
        case "Distance": return t("{name} {value} a month{repeat}", { name: g.exerciseId ? name : t("Cardio"), value, repeat });
    }
}

/** The title without its numbers, for "Hide sensitive numbers". */
export const privateTitle = (g: GoalData, name?: string) =>
    g.kind === "BodyWeight" ? t("Body weight goal") : g.kind === "BodyFat" ? t("Body fat goal") : goalTitle(g, name);

/** For a row that also shows how far along it is: "3 sessions a week", without the "for 8 weeks" that `doneText` counts. */
export const rowTitle = (title: (g: GoalData) => string, g: GoalData) => title({ ...g, periods: null });

/** How far along: "2/8 weeks" when it has to hold for a while, else "25%". */
export const doneText = (g: GoalData) => isPeriodic(g.kind) && (g.periods ?? 1) > 1
    ? `${g.progress?.periodsDone ?? 0}/${periods(g.periods!, g.kind)}` : `${Math.floor((g.progress?.done ?? 0) * 100)}%`;

/** Where they are, for the line under the title. */
export function nowText(g: GoalData): string {
    const p = g.progress;
    if (!p) return "";
    if (isPeriodic(g.kind)) {
        const count = `${num(p.current ?? 0)}/${num(g.target)}`;
        return g.kind === "Frequency" ? t("{value} this week", { value: count }) : t("{value} km this month", { value: count });
    }
    if (p.current == null) return t("Nothing logged yet");
    return t("{value} now", { value: formatValue(g.kind, p.current) });
}

/** When it is likely reached: "5 May – 20 Jun", "Around 5 May". Null without a date. */
export function shortEta(g: GoalData, now = new Date()): string | null {
    const eta = g.progress?.eta;
    if (eta?.from) {
        const from = formatGoalDate(eta.from, now);
        return !eta.to ? t("From {from}", { from }) : eta.to === eta.from ? t("Around {from}", { from }) : `${from} – ${formatGoalDate(eta.to, now)}`;
    }
    return g.progress?.projectedOn ? t("Around {from}", { from: formatGoalDate(g.progress.projectedOn, now) }) : null;
}

function liftOutlook(g: GoalData, now: Date): string {
    const eta = g.progress?.eta, when = shortEta(g, now);
    if (!eta) return t("Date after 8 weeks of data");
    if (eta.outlook === "NotOnTrend") return t("Not on track");
    if (!eta.from || !when) return t("Over 12 weeks away");
    if (!g.deadline) return when;
    const deadline = formatGoalDate(g.deadline, now);
    if (eta.from > g.deadline) return t("Behind · {when}, deadline {deadline}", { when, deadline });
    return eta.to && eta.to <= g.deadline ? t("On track · {when}", { when }) : t("{when}, deadline {deadline}", { when, deadline });
}

/** When it's going to happen, in a few words. `predictions`: whether they're on in Settings. */
export function outlookText(g: GoalData, now = new Date(), predictions = true): string {
    const p = g.progress;
    if (g.status === "Achieved") return t("Reached on {value}", { value: formatGoalDate(g.achievedOn!, now) });
    if (!p || g.status === "Archived") return "";
    const when = shortEta(g, now), deadline = g.deadline && formatGoalDate(g.deadline, now);
    if (g.status === "Missed") return when ? t("Deadline was {deadline} · {when}", { deadline: deadline!, when }) : t("Deadline was {deadline}", { deadline: deadline! });
    if (!predictions) return deadline ? t("By {date}", { date: deadline }) : "";
    if (g.kind === "Lift") return liftOutlook(g, now);
    if (when) {
        if (!deadline) return when;
        return p.projectedOn! > g.deadline! ? t("Behind · {when}, deadline {deadline}", { when, deadline }) : t("On track · {when}", { when });
    }
    if (isPeriodic(g.kind)) return t("Above your usual");
    return p.ratePerWeek == null ? t("Date after a few weeks of data") : t("Not on track");
}

/** For a row on the dashboard. */
export function shortOutlook(g: GoalData, now = new Date()): string {
    if (g.status === "Missed") return t("Deadline passed");
    return shortEta(g, now) ?? (g.deadline ? t("By {date}", { date: formatGoalDate(g.deadline, now) }) : "");
}

/** "−0.7 kg a week". */
export function rateText(kind: GoalKind, perWeek: number): string {
    const sign = perWeek < 0 ? "−" : "+";
    const size = Math.abs(perWeek);
    return kind === "CardioTime" ? t("{sign}{value} a week", { sign, value: formatTime(size) })
        : t("{sign}{value} a week", { sign, value: `${size.toLocaleString(locale(), { maximumFractionDigits: 2 })}${kind === "BodyFat" ? "%" : " kg"}` });
}

/** How fast it has to go from here to make the deadline, per week; null without one or once there. */
export function neededPerWeek(g: GoalData, now = new Date()): number | null {
    if (g.status !== "Active" || !g.deadline || isPeriodic(g.kind) || g.progress?.current == null) return null;
    const [y, m, d] = g.deadline.split("-").map(Number);
    const days = Math.round((new Date(y, m - 1, d).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
    const left = g.target - g.progress.current;
    return days > 0 && (g.lowerIsBetter ? left < 0 : left > 0) ? (left / days) * 7 : null;
}

const ORDER = { Missed: 0, Active: 1, Achieved: 2, Archived: 3 } as const;

/** What needs an answer first, then what's going on, then what's done. */
export const sortGoals = (goals: GoalData[]) => [...goals].sort((a, b) =>
    ORDER[a.status] - ORDER[b.status] || (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
