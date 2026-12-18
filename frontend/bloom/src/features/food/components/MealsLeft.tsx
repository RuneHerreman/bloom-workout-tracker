import { UtensilsCrossed } from "../../../components/icons/index.tsx";
import { mealsLeftText } from "../mealsLeft.ts";
import type { NextMealData } from "../types.ts";
import {t} from "../../../i18n/index.ts";

interface Props {
    plan: NextMealData;
    /** Opens Add food at that hour. */
    onAdd: (hour: number) => void;
}

/** "2 meals left · next around 19:00: ~850 kcal, 50 g protein" under the day's bars (#179). */
function MealsLeft({ plan, onAdd }: Props) {
    const { headline, detail, hour } = mealsLeftText(plan);
    const body = (
        <>
            <UtensilsCrossed size={16} aria-hidden />
            <span className="food-meals-left-text"><strong>{headline}</strong> · {detail}</span>
        </>
    );
    const title = plan.isDefault ? t("Based on your waking hours; Bloom learns your meal times from a week of complete days.") : undefined;
    return hour == null
        ? <p className="food-meals-left" title={title}>{body}</p>
        : <button type="button" className="food-meals-left is-action" title={title} onClick={() => onAdd(hour)}>{body}</button>;
}

export default MealsLeft;
