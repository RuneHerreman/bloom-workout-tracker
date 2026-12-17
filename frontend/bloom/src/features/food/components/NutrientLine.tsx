import type { NutrientsData } from "../types.ts";
import { formatGrams, formatKcal } from "../foodMath.ts";
import {t} from "../../../i18n/index.ts";

/** "375 kcal · P 15 · F 6 · C 60": one quiet line, macros in grams. */
function NutrientLine({ n, className = "" }: { n: NutrientsData; className?: string }) {
    return (
        <span className={`food-nutrient-line ${className}`}>
            <b>{formatKcal(n.kcal)} kcal</b>
            <span><abbr title={t("Protein")}>P</abbr> {formatGrams(n.proteinG)}</span>
            <span><abbr title={t("Fat")}>F</abbr> {formatGrams(n.fatG)}</span>
            <span><abbr title={t("Carbs")}>C</abbr> {formatGrams(n.carbsG)}</span>
        </span>
    );
}

export default NutrientLine;
