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

/** Where they are, for the line under the title. */
export function nowText(g: GoalData): string {
    const p = g.progress;
    if (!p) return "";
    if (isPeriodic(g.kind)) {
        const now = g.kind === "Frequency" ? t("{value} this week", { value: formatValue(g.kind, p.current ?? 0) }) : t("{value} this month", { value: formatValue(g.kind, p.current ?? 0) });
        return (g.periods ?? 1) > 1 ? t("{now} · {value} of {value2}", { now, value: p.periodsDone ?? 0, value2: periods(g.periods!, g.kind) }) : now;
    }
    if (p.current == null) return t("Nothing logged yet");
    return `${t("{value} now", { value: formatValue(g.kind, p.current) })}${g.startValue != null ? t(" · started at {value}", { value: formatValue(g.kind, g.startValue) }) : ""}`;
}

/** When a lift is likely reached: "between 5 May and 20 Jun". Null without dates. */
function etaRange(g: GoalData, now: Date): string | null {
    const eta = g.progress?.eta;
    if (!eta?.from) return null;
    const from = formatGoalDate(eta.from, now);
    if (!eta.to) return t("from {from}, but it may take more than 12 weeks", { from });
    return eta.to === eta.from ? t("around {from}", { from }) : t("between {from} and {to}", { from, to: formatGoalDate(eta.to, now) });
}

/** The same for a tight spot: "5 May – 20 Jun", "Around 5 May". Null without a date. */
export function shortEta(g: GoalData, now = new Date()): string | null {
    const eta = g.progress?.eta;
    if (eta?.from) {
        const from = formatGoalDate(eta.from, now);
        return !eta.to ? t("From {from}", { from }) : eta.to === eta.from ? t("Around {from}", { from }) : `${from} – ${formatGoalDate(eta.to, now)}`;
    }
    return g.progress?.projectedOn ? t("Around {from}", { from: formatGoalDate(g.progress.projectedOn, now) }) : null;
}

function liftOutlook(g: GoalData, now: Date): string {
    const eta = g.progress?.eta, deadline = g.deadline && formatGoalDate(g.deadline, now);
    if (!eta) return t("Needs about 8 weeks of data for a date.");
    if (eta.outlook === "NotOnTrend") return t("Not on your current trend.");
    const when = etaRange(g, now);
    if (!when) return t("More than 12 weeks away on your current trend.");
    if (!deadline) return t("Likely {when}.", { when });
    if (eta.from! > g.deadline!) return t("Likely {when}, after your deadline of {deadline}.", { when, deadline });
    return eta.to && eta.to <= g.deadline! ? t("On track: likely {when}; deadline {deadline}.", { when, deadline }) : t("Likely {when}; deadline {deadline}.", { when, deadline });
}

/** When it's going to happen, in a sentence. `predictions`: whether they're on in Settings. */
export function outlookText(g: GoalData, now = new Date(), predictions = true): string {
    const p = g.progress;
    if (g.status === "Achieved") return t("Reached on {value}", { value: formatGoalDate(g.achievedOn!, now) });
    if (!p || g.status === "Archived") return "";
    const when = p.projectedOn ? formatGoalDate(p.projectedOn, now) : null;
    if (g.status === "Missed") {
        const there = etaRange(g, now) ?? (when && t("around {from}", { from: when }));
        return there ? t("The deadline was {date}; at this pace you get there {there}.", { date: formatGoalDate(g.deadline!, now), there }) : t("The deadline was {date}.", { date: formatGoalDate(g.deadline!, now) });
    }
    if (!predictions) return g.deadline ? t("Deadline {date}.", { date: formatGoalDate(g.deadline, now) }) : "";
    if (g.kind === "Lift") return liftOutlook(g, now);
    if (when) {
        if (g.deadline && p.projectedOn! > g.deadline) return t("At this pace around {when}, after your deadline of {value}.", { when, value: formatGoalDate(g.deadline, now) });
        return g.deadline ? t("On track: around {when}, deadline {date}.", { when, date: formatGoalDate(g.deadline, now) }) : t("At this pace: around {when}.", { when });
    }
    if (isPeriodic(g.kind)) return t("It takes more than your usual {value}.", { value: periodWord(g.kind) });
    return p.ratePerWeek == null ? t("A projected date shows after a few weeks of data.") : t("Not moving toward it at this pace.");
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
