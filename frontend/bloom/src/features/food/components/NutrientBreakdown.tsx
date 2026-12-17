import { useEffect, useState } from "react";
import type { NutrientData, NutrientsData, NutrientTargetsData, NutritionTargetsData } from "../types.ts";
import { getNutrients, getNutrientTargets } from "../api.ts";
import { formatKcal } from "../foodMath.ts";
import {t} from "../../../i18n/index.ts";

/** Below this share of the calories a nutrient's amount is marked partial: it's what some foods had, not the whole. */
const PARTIAL = 0.8;

/** Where a goal sits along a bar, the same on every row so they read at a glance; a maximum is the bar's end. */
const GOAL_AT = 0.6;

/** MacroFactor's sections; energy is a single row, so it goes on top without a heading of its own. */
const GROUPS: { group: NutrientData["group"]; title: string | null; cls: string }[] = [
    { group: "Energy", title: null, cls: "energy" },
    { group: "Carbs", title: t("Carb breakdown"), cls: "carbs" },
    { group: "Fat", title: t("Fat breakdown"), cls: "fat" },
    { group: "Protein", title: t("Protein breakdown"), cls: "protein" },
    { group: "Vitamins", title: t("Vitamins"), cls: "vitamins" },
    { group: "Minerals", title: t("Minerals"), cls: "minerals" },
    { group: "Other", title: t("Other"), cls: "other" },
];

/** The fields of NutrientsData that hold a core nutrient. */
const CORE: Record<string, keyof NutrientsData> = { energy: "kcal", protein: "proteinG", carbs: "carbsG", fat: "fatG", fibre: "fibreG" };

/** A nutrient's target: aim for at least `goal`, stay under `max`; either may be missing. `basis` says where it's from. */
interface NutrientTarget { goal: number | null; max: number | null; basis?: string | null }

interface Row {
    key: string;
    name: string;
    unit: string;
    value: number | null;
    /** Share of the calories behind the value, 0–1. */
    coverage: number;
    target: NutrientTarget | null;
}

interface NutrientBreakdownProps {
    n: NutrientsData;
    /** The day's calorie and macro targets. */
    targets: NutritionTargetsData | null;
    /** The day (yyyy-MM-dd) whose nutrient goals and limits the other rows show; left out, they show none. */
    date?: string;
    /** Per nutrient, the share of the calories that knows it (a day's, from the server). */
    coverage?: Record<string, number> | null;
    /** Or the foods behind `n` (a plate), to work it out here. Neither: `n` is one food, which knows what it lists. */
    items?: NutrientsData[];
    /** Section headings' level: h3 in a dialog's body. */
    headingId: string;
}

/**
 * Every nutrient, MacroFactor's nutrient overview: a bar per nutrient in its group's colour, the goal a tick on it, a
 * maximum its end. A value known for only part of the calories says so; an unknown one is a dash. Used for a day (and
 * its week), a food, an entry and a plate.
 */
function NutrientBreakdown({ n, targets, date, coverage, items, headingId }: NutrientBreakdownProps) {
    const [catalog, setCatalog] = useState<NutrientData[] | null>(null);
    const [own, setOwn] = useState<{ date: string; targets: NutrientTargetsData | null } | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let live = true;
        getNutrients().then(list => { if (live) setCatalog(list); }).catch(() => { if (live) setFailed(true); });
        return () => { live = false; };
    }, []);

    useEffect(() => {
        if (!date) return;
        let live = true;
        // Without them the bars still show the amounts: a failed load isn't worth an error here.
        getNutrientTargets(date).then(each => { if (live) setOwn({ date, targets: each }); }).catch(() => {});
        return () => { live = false; };
    }, [date]);
    const nutrientTargets = own && own.date === date ? own.targets : null;

    if (failed) return <p className="food-muted">{t("Couldn't load the list of nutrients.")}</p>;
    if (!catalog) return null;
    const cover = coverage ?? (items ? coverageOf(items) : knownIn(n));
    const groups = GROUPS.map(g => ({ ...g, rows: rowsOf(catalog, g.group, n, cover, key => macroTarget(key, targets) ?? nutrientTarget(key, nutrientTargets)) }))
        .filter(g => g.rows.length > 0);
    const anyPartial = groups.some(g => g.rows.some(r => r.value != null && r.coverage > 0 && r.coverage < PARTIAL));
    return (
        <div className="food-nutrients">
            {groups.map(({ group, title, cls, rows }) => (
                <section key={group} className={`food-nutrients-group ${cls}`}
                    aria-labelledby={title ? `${headingId}-${group}` : undefined} aria-label={title ? undefined : group}>
                    {title && <h3 id={`${headingId}-${group}`} className="food-nutrients-title">{title}</h3>}
                    <ul>
                        {rows.map(r => <NutrientRow key={r.key} row={r} />)}
                    </ul>
                </section>
            ))}
            {anyPartial && (
                <p className="food-muted food-nutrients-note">
                    <span className="food-nutrients-partial">{t("partial")}</span>{" "}{t("means only foods making up part of the calories list it.")}
                </p>
            )}
        </div>
    );
}

function NutrientRow({ row }: { row: Row }) {
    const known = row.value != null && row.coverage > 0;
    const partial = known && row.coverage < PARTIAL;
    const value = known ? row.value! : 0;
    const each = row.target;
    // The number to read against: the goal when there is one, else the limit.
    const ref = each?.goal ?? each?.max ?? null;
    const limitOnly = each?.goal == null && each?.max != null;
    return (
        <li className={`food-nutrients-row${known ? "" : " is-unknown"}`}>
            <span className="food-nutrients-name">
                {row.name}
                {partial && (
                    <span className="food-nutrients-partial" title={t("Known for foods making up {value}% of the calories", { value: Math.round(row.coverage * 100) })}>
                        {t("partial")}<span className="sr-only">{t(", from foods making up {value}% of the calories", { value: Math.round(row.coverage * 100) })}</span>
                    </span>
                )}
            </span>
            <span className="food-nutrients-value" title={each?.basis ?? undefined}>
                {known ? amount(value, row.unit) : <span aria-label={t("Unknown")}>—</span>}
                {ref != null && <>{limitOnly ? t(" / max ") : " / "}{amount(ref, row.unit)}</>}
                {(known || ref != null) && <> <span className="food-nutrients-unit">{row.unit}</span></>}
            </span>
            <span className="food-nutrients-pct">
                {ref == null ? t("No target") : known && ref > 0 ? `${Math.round((value / ref) * 100)}%` : ""}
            </span>
            <Bar value={value} target={each} />
        </li>
    );
}

/** The bar: tinted in the group's colour when there's a target, filled up to the amount, a tick at the goal, a maximum at the end. */
function Bar({ value, target }: { value: number; target: NutrientTarget | null }) {
    const goal = target?.goal != null && target.goal > 0 ? target.goal : null;
    const max = target?.max != null && target.max > 0 ? target.max : null;
    let at: (v: number) => number = () => 0;
    let tinted = false;
    if (goal != null && max != null && max > goal) {
        at = v => v <= goal ? (v / goal) * GOAL_AT : GOAL_AT + ((v - goal) / (max - goal)) * (1 - GOAL_AT);
        tinted = true;
    } else if (goal != null) {
        at = v => (v / goal) * GOAL_AT;
        tinted = true;
    } else if (max != null) {
        at = v => v / max;
        tinted = true;
    }
    const width = Math.min(1, Math.max(0, at(value)));
    return (
        <span className={`food-nutrients-bar${tinted ? " is-tinted" : ""}`} aria-hidden>
            {width > 0 && <span className="food-nutrients-fill" style={{ width: `${width * 100}%` }} />}
            {goal != null && <span className="food-nutrients-tick" style={{ left: `${GOAL_AT * 100}%` }} />}
        </span>
    );
}

/** Calories and the macros against the day's targets, as goals; the rest has none yet. */
function macroTarget(key: string, each: NutritionTargetsData | null): NutrientTarget | null {
    if (!each) return null;
    const goal = key === "energy" ? each.kcal : key === "protein" ? each.proteinG : key === "carbs" ? each.carbsG : key === "fat" ? each.fatG : null;
    return goal == null ? null : { goal, max: null };
}

/** The other nutrients against their goal and limit: yours, or the reference values. Off or none: no target. */
function nutrientTarget(key: string, each: NutrientTargetsData | null): NutrientTarget | null {
    const found = each?.nutrients.find(x => x.key === key);
    if (!found || found.source === "Off" || (found.min == null && found.max == null)) return null;
    return { goal: found.min, max: found.max, basis: found.basis };
}

/** One food knows what it lists, all of it. */
function knownIn(n: NutrientsData): Record<string, number> {
    const known: Record<string, number> = Object.fromEntries(Object.keys(n.other ?? {}).map(k => [k, 1]));
    if (n.fibreG != null) known.fibre = 1;
    return known;
}

/** Like the server's NutrientCoverage: per nutrient, the share of the calories from items that know it. */
function coverageOf(items: NutrientsData[]): Record<string, number> {
    const total = items.reduce((s, i) => s + i.kcal, 0);
    const weight = (i: NutrientsData) => total > 0 ? i.kcal : 1;
    const whole = total > 0 ? total : items.length;
    const cover: Record<string, number> = {};
    for (const i of items) for (const k of Object.keys(knownIn(i))) cover[k] = (cover[k] ?? 0) + weight(i) / whole;
    return cover;
}

/** A group's rows in catalog order (the group's own total first); net carbs (carbs − fibre) after fibre when it's known. */
function rowsOf(catalog: NutrientData[], group: NutrientData["group"], n: NutrientsData, cover: Record<string, number>,
    targetOf: (key: string) => NutrientTarget | null): Row[] {
    const rows: Row[] = [];
    for (const x of catalog.filter(c => c.group === group)) {
        const field = CORE[x.key];
        const value = field ? (n[field] as number | null | undefined) ?? null : n.other?.[x.key] ?? null;
        const always = field && x.key !== "fibre";
        rows.push({ key: x.key, name: x.name, unit: x.unit, value, coverage: always ? 1 : cover[x.key] ?? 0, target: targetOf(x.key) });
        if (x.key === "fibre" && n.fibreG != null) {
            rows.push({ key: "net_carbs", name: t("Net carbs"), unit: "g", value: Math.max(0, n.carbsG - n.fibreG),
                coverage: cover.fibre ?? 0, target: null });
        }
    }
    return rows;
}

/** Whole numbers from 10 up, one decimal below (B12 in µg, copper in mg), kcal with a thousands separator. */
function amount(v: number, unit: string): string {
    if (unit === "kcal") return formatKcal(v);
    return v >= 10 ? Math.round(v).toLocaleString("en-GB") : v.toLocaleString("en-GB", { maximumFractionDigits: v < 1 ? 2 : 1 });
}

export default NutrientBreakdown;
