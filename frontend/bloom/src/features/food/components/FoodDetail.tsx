import Button from "../../../components/ui/Button.tsx";
import type { ButtonHTMLAttributes, FormEvent, ReactNode } from "react";
import { ChevronLeft } from "../../../components/icons/index.tsx";
import type { NutrientsData, NutritionTargetsData } from "../types.ts";
import { FoodName } from "./Macro.tsx";
import { FoodFacts, TargetImpact } from "./FoodFacts.tsx";
import NutrientBreakdown from "./NutrientBreakdown.tsx";
import {t} from "../../../i18n/index.ts";

interface RoundActionProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "title"> {
    icon: ReactNode;
    label: string;
    danger?: boolean;
}

/**
 * MacroFactor's round action (Edit, Duplicate, Remove): an icon with its label under it on phones; wider screens show
 * the icon alone in the title row, the label as its tooltip (and still its accessible name).
 */
export function RoundAction({ icon, label, danger, className, ...button }: RoundActionProps) {
    return (
        <button type="button" {...button} title={label} className={`food-round-action${danger ? " food-danger" : ""}${className ? ` ${className}` : ""}`}>
            <span aria-hidden>{icon}</span>{label}
        </button>
    );
}

interface FoodDetailProps {
    /** The popup's own top bar, right of the close button: when it was eaten. */
    bar?: ReactNode;
    name: string;
    brand?: string | null;
    /** A back chevron left of the name (the add sheet's steps). */
    onBack?: () => void;
    /** `RoundAction`s: in the title row on wider screens, under the numbers on phones. */
    actions: ReactNode;
    n: NutrientsData;
    /** The rest of the day, what "Day" in the impact rings adds this food to. */
    day: NutrientsData;
    targets: NutritionTargetsData | null;
    /** The day (yyyy-MM-dd) the food is logged on: whose nutrient goals and limits the bars show. */
    date: string;
    /** Id for the nutrient list's heading; leave out to skip the list (a quick add has no nutrients beyond the macros). */
    breakdownId?: string;
    onSubmit: (e: FormEvent) => void;
    /** Right under the calories (a recipe's steps, to cook from). */
    instructions?: ReactNode;
    /** Fields under the numbers and rings (a quick add's values). */
    children?: ReactNode;
    /** The bottom bar: the amount and the step's buttons. */
    foot: ReactNode;
}

/**
 * One food in detail, MacroFactor's layout, the same for a food about to be logged and an entry already logged: the
 * name, calories and macros, the round actions, the impact on the day's targets, every nutrient as a bar, and a
 * bottom bar to log or save.
 */
function FoodDetail({ bar, name, brand, onBack, actions, n, day, targets, date, breakdownId, onSubmit, children, instructions, foot }: FoodDetailProps) {
    return (
        <form className="food-form food-sheet-form food-detail" onSubmit={onSubmit} noValidate>
            {bar && <div className="food-sheet-bar">{bar}</div>}
            <div className="food-detail-title">
                {onBack && (
                    <Button variant="ghost" iconOnly icon={<ChevronLeft size={20} aria-hidden />} label={t("Back")} onClick={onBack} />
                )}
                {/* A popup of its own opens here: on the time, a phone would select it straight away. */}
                <p className="food-step-name" {...(bar ? { tabIndex: -1, "data-start": "" } : {})}><FoodName name={name} brand={brand} /></p>
            </div>
            <FoodFacts n={n} />
            <div className="food-detail-actions">{actions}</div>
            {instructions}
            <TargetImpact n={n} day={day} targets={targets} />
            {breakdownId && <NutrientBreakdown n={n} targets={targets} date={date} headingId={breakdownId} />}
            {children}
            <div className="food-sheet-foot food-amount-foot">{foot}</div>
        </form>
    );
}

export default FoodDetail;
