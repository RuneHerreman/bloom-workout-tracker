import type { NutrientsData } from "../../../assets/js/data/apiTypes.ts";
import { formatGrams, formatKcal } from "../foodMath.ts";

/** "375 kcal · P 15 · C 60 · F 6": one quiet line, macros in grams. */
function NutrientLine({ n, className = "" }: { n: NutrientsData; className?: string }) {
    return (
        <span className={`food-nutrient-line ${className}`}>
            <b>{formatKcal(n.kcal)} kcal</b>
            <span><abbr title="Protein">P</abbr> {formatGrams(n.proteinG)}</span>
            <span><abbr title="Carbs">C</abbr> {formatGrams(n.carbsG)}</span>
            <span><abbr title="Fat">F</abbr> {formatGrams(n.fatG)}</span>
        </span>
    );
}

export default NutrientLine;
