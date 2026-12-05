import type { MealName } from "../../../assets/js/data/apiTypes.ts";
import { MEALS } from "../foodMath.ts";

/** Which meal an entry belongs to, as a segmented control. */
function MealPicker({ value, onChange }: { value: MealName; onChange: (meal: MealName) => void }) {
    return (
        <div className="tool-field">
            <span>Meal</span>
            <div className="segmented food-meal-picker" role="radiogroup" aria-label="Meal">
                {MEALS.map(m => (
                    <button key={m} type="button" role="radio" aria-checked={value === m}
                        className={`segmented-item${value === m ? " active" : ""}`} onClick={() => onChange(m)}>
                        {m}
                    </button>
                ))}
            </div>
        </div>
    );
}

export default MealPicker;
