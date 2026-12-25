import { SkeletonRows } from "../../../components/general/Skeleton.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import Button from "../../../components/ui/Button.tsx";
import { useEffect, useState, type FormEvent } from "react";
import type { NutrientData, NutrientTargetBody, NutrientTargetData, NutrientTargetsData } from "../types.ts";
import { getNutrients, setNutrientTargets } from "../api.ts";
import { parseAmount } from "../foodMath.ts";
import {t} from "../../../i18n/index.ts";

/** Energy and the macros have the calorie and macro targets; everything else can get a goal and a limit here. */
const MACROS = new Set(["energy", "protein", "carbs", "fat"]);

const GROUP_TITLES: Record<NutrientData["group"], string> = {
    Energy: "Energy", Carbs: "Carbs", Fat: "Fat", Protein: "Protein", Vitamins: "Vitamins", Minerals: "Minerals", Other: "Other",
};

interface Field { min: string; max: string }

interface NutrientTargetsEditorProps {
    targets: NutrientTargetsData;
    /** The client's date: your targets apply from this day on, earlier days keep theirs. */
    from: string;
    onSaved: (targets: NutrientTargetsData) => void;
    onCancel: () => void;
}

const text = (v: number | null | undefined) => (v == null ? "" : String(v));

/**
 * Your own goal and limit per nutrient. Each field starts at what applies now (yours or the reference value); a
 * changed row is saved as yours, "Reset" puts the reference value back, and an emptied row means no target.
 */
function NutrientTargetsEditor({ targets, from, onSaved, onCancel }: NutrientTargetsEditorProps) {
    const [catalog, setCatalog] = useState<NutrientData[] | null>(null);
    const byKey = new Map(targets.nutrients.map(entry => [entry.key, entry]));
    const [fields, setFields] = useState<Record<string, Field>>(() => Object.fromEntries(targets.nutrients.map(entry => [entry.key, start(entry)])));
    const [tried, setTried] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let live = true;
        getNutrients().then(list => { if (live) setCatalog(list.filter(n => !MACROS.has(n.key))); }).catch(() => { if (live) setError(t("Couldn't load the list of nutrients.")); });
        return () => { live = false; };
    }, []);

    const field = (key: string): Field => fields[key] ?? { min: "", max: "" };
    const set = (key: string, change: Partial<Field>) => setFields(f => ({ ...f, [key]: { ...field(key), ...change } }));
    const reference = (key: string): Field => ({ min: text(byKey.get(key)?.referenceMin), max: text(byKey.get(key)?.referenceMax) });
    const rowError = (key: string): string | null => {
        const { min, max } = field(key);
        const lo = parseAmount(min), hi = parseAmount(max);
        if (Number.isNaN(lo) || Number.isNaN(hi)) return t("Enter a number.");
        if (hi === 0) return t("A limit is above 0.");
        if (lo != null && hi != null && lo > hi) return t("The goal is above the limit.");
        return null;
    };

    async function save(e: FormEvent) {
        e.preventDefault();
        if (!catalog || busy) return;
        if (catalog.some(n => rowError(n.key))) { setTried(true); return; }
        const own: NutrientTargetBody[] = [];
        for (const n of catalog) {
            const f = field(n.key), ref = reference(n.key);
            if (same(f, ref)) continue;
            const min = parseAmount(f.min), max = parseAmount(f.max);
            own.push(min == null && max == null ? { key: n.key, off: true } : { key: n.key, min, max });
        }
        setBusy(true);
        setError(null);
        try {
            onSaved(await setNutrientTargets({ nutrients: own, from }));
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save, try again."));
            setBusy(false);
        }
    }

    if (!targets.hasCalorieTargets) {
        return (
            <div className="food-ntargets">
                <p className="ui-field-hint">{t("Set your calorie targets first: your own nutrient targets are kept with them.")}</p>
                <div className="food-sheet-foot"><div className="food-foot-buttons">
                    <Button variant="secondary" onClick={onCancel}>{t("Back")}</Button>
                </div></div>
            </div>
        );
    }

    const groups = catalog ? (Object.keys(GROUP_TITLES) as NutrientData["group"][])
        .map(g => ({ group: g, rows: catalog.filter(n => n.group === g) })).filter(g => g.rows.length > 0) : [];
    return (
        <form className="food-form food-ntargets" onSubmit={save} noValidate>
            <p className="ui-field-hint food-ntargets-intro">
                {t("Starts at reference values for you.")}{" "}<InfoHint label={t("Reference values")}><p>{t("Goals and limits start at reference values for your age, sex, weight and calories: EFSA's, the US's where EFSA has none. Change one to make it yours; empty both for no target.")}</p></InfoHint>
                {targets.sexMissing && t(" Set your sex in your profile for exact values; until then the lower of men's and women's is used.")}
            </p>
            {!catalog && !error && <SkeletonRows count={5} height="3rem" label={t("Loading")} />}
            {groups.map(({ group, rows }) => (
                <section key={group} className="food-ntargets-group" aria-labelledby={`food-ntargets-${group}`}>
                    <div className="food-ntargets-head">
                        <h3 id={`food-ntargets-${group}`} className="ui-card-title">{GROUP_TITLES[group]}</h3>
                        <span aria-hidden>{t("Goal")}</span>
                        <span aria-hidden>{t("Limit")}</span>
                    </div>
                    <ul>
                        {rows.map(n => {
                            const entry = byKey.get(n.key);
                            const f = field(n.key);
                            const changed = !same(f, reference(n.key));
                            const err = tried ? rowError(n.key) : null;
                            return (
                                <li key={n.key} className="food-ntargets-row">
                                    <div className="food-ntargets-name">
                                        <span>{n.name}</span>
                                        <span className="food-ntargets-basis">
                                            {changed ? t("Your own") : entry?.basis ?? t("No reference value")}
                                        </span>
                                    </div>
                                    <label className="food-ntargets-field">
                                        <input inputMode="decimal" value={f.min} aria-invalid={err ? true : undefined} aria-label={t("{name} goal, {unit}", { name: n.name, unit: n.unit })}
                                            placeholder="—" onChange={e => set(n.key, { min: e.target.value })} />
                                    </label>
                                    <label className="food-ntargets-field">
                                        <input inputMode="decimal" value={f.max} aria-invalid={err ? true : undefined} aria-label={t("{name} limit, {unit}", { name: n.name, unit: n.unit })}
                                            placeholder="—" onChange={e => set(n.key, { max: e.target.value })} />
                                    </label>
                                    <span className="food-ntargets-unit">{n.unit}</span>
                                    <Button variant="ghost" className="food-ntargets-reset" disabled={!changed}
                                        aria-label={t("Reset {name}", { name: n.name })} onClick={() => set(n.key, reference(n.key))}>{t("Reset")}</Button>
                                    {err && <p className="ui-field-hint error food-ntargets-error" role="alert">{err}</p>}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}
            <div className="food-sheet-foot">
                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <div className="food-foot-buttons">
                    <Button variant="secondary" disabled={busy}
                        onClick={() => setFields(Object.fromEntries((catalog ?? []).map(n => [n.key, reference(n.key)])))}>{t("Reset all")}</Button>
                    <Button variant="primary" type="submit" disabled={busy || !catalog}>{busy ? t("Saving…") : t("Save targets")}</Button>
                </div>
            </div>
        </form>
    );
}

/** A row starts at what applies: yours (empty when off), else the reference value. */
function start(entry: NutrientTargetData): Field {
    return entry.source === "Off" ? { min: "", max: "" } : { min: text(entry.min), max: text(entry.max) };
}

function same(a: Field, b: Field): boolean {
    const eq = (x: string, y: string) => (parseAmount(x) ?? null) === (parseAmount(y) ?? null);
    return eq(a.min, b.min) && eq(a.max, b.max);
}

export default NutrientTargetsEditor;
