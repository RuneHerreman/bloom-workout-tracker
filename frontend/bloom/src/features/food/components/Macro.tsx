import { Flame } from "../../../components/icons/index.tsx";
import type { NutrientsData } from "../types.ts";
import { calmCaps, formatGrams, formatKcal } from "../foodMath.ts";
import {t} from "../../../i18n/index.ts";

/** Protein, fat, carbs: MacroFactor's order, and the order of the macro colours (--macro-protein, --macro-fat, --macro-carbs). */
export const MACROS = [
    { key: "proteinG", label: t("Protein"), letter: "P", cls: "protein", kcalPerG: 4 },
    { key: "fatG", label: t("Fat"), letter: "F", cls: "fat", kcalPerG: 9 },
    { key: "carbsG", label: t("Carbs"), letter: "C", cls: "carbs", kcalPerG: 4 },
] as const;

/** Calories and the three macros, in that order: the rows of every "against your targets" view. */
export const NUTRIENT_ROWS = [
    { key: "kcal", label: t("Calories"), letter: "kcal", cls: "kcal", unit: "kcal" },
    ...MACROS.map(m => ({ key: m.key, label: m.label, letter: m.letter, cls: m.cls, unit: "g" })),
] as const;

/** The kcal mark: a small flame (MacroFactor's), named for screen readers. */
export function KcalMark() {
    return <><Flame className="food-flame" size={13} aria-hidden /><span className="sr-only"> kcal</span></>;
}

/** "432 🔥  58 (P)  9 (F)  31 (C)": numbers with a round badge each, the way an hour (or a plate) totals up. */
export function MacroBadges({ n }: { n: NutrientsData }) {
    return (
        <span className="food-badges">
            <span className="food-badge-item"><b>{formatKcal(n.kcal)}</b><span className="food-badge kcal"><KcalMark /></span></span>
            {MACROS.map(m => (
                <span key={m.key} className="food-badge-item">
                    {formatGrams(n[m.key])}<abbr className={`food-badge ${m.cls}`} title={m.label}>{m.letter}</abbr>
                </span>
            ))}
        </span>
    );
}

/** "52P 1F 19C": the compact line under a food's name. */
export function MacroLine({ n }: { n: NutrientsData }) {
    return (
        <span className="food-macro-line">
            {MACROS.map(m => (
                <span key={m.key}>{formatGrams(n[m.key])}<abbr title={m.label}>{m.letter}</abbr></span>
            ))}
        </span>
    );
}

/** A food's name with its brand after it, muted: "Penne by Barilla". Wraps as one phrase, no dangling separator. */
export function FoodName({ name, brand }: { name: string; brand?: string | null }) {
    return <>{calmCaps(name)}{brand && <span className="food-brand">{" "}{t("by {value}", { value: calmCaps(brand) })}</span>}</>;
}
