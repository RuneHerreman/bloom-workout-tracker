import type { ServingSizeData } from "../../../assets/js/data/apiTypes.ts";
import type { AmountUnit } from "../foodMath.ts";

interface AmountFieldsProps {
    quantity: string;
    onQuantity: (v: string) => void;
    unit: AmountUnit;
    onUnit: (unit: AmountUnit) => void;
    servings: readonly ServingSizeData[];
}

/** How much: a number, and whether it's grams or one of the food's servings. */
function AmountFields({ quantity, onQuantity, unit, onUnit, servings }: AmountFieldsProps) {
    const value = unit.kind === "grams" ? "g" : `s:${unit.serving.name}`;
    return (
        <div className="tool-field-row">
            <label className="tool-field">
                <span>Amount</span>
                <input type="text" inputMode="decimal" autoComplete="off" value={quantity}
                    onChange={e => onQuantity(e.target.value)} autoFocus onFocus={e => e.target.select()} />
            </label>
            <label className="tool-field">
                <span>Unit</span>
                <select value={value} onChange={e => {
                    const v = e.target.value;
                    const serving = servings.find(s => `s:${s.name}` === v);
                    onUnit(serving ? { kind: "serving", serving } : { kind: "grams" });
                }}>
                    <option value="g">grams</option>
                    {servings.map(s => <option key={s.name} value={`s:${s.name}`}>{s.name} ({s.grams} g)</option>)}
                </select>
            </label>
        </div>
    );
}

export default AmountFields;
