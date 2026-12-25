import { useId } from "react";
import type { ServingSizeData } from "../types.ts";
import type { AmountUnit } from "../foodMath.ts";
import Select from "../../../components/ui/Select.tsx";
import {t} from "../../../i18n/index.ts";

interface AmountFieldsProps {
    quantity: string;
    onQuantity: (v: string) => void;
    unit: AmountUnit;
    onUnit: (unit: AmountUnit) => void;
    servings: readonly ServingSizeData[];
    /** Adds "New portion…" to the units; picking it asks for one. */
    onNewPortion?: () => void;
    /** Why the amount can't be used; tied to the amount field. */
    error?: string | null;
    autoFocus?: boolean;
}

const NUMBER_RE = /^\d*[.,]?\d*$/;

/**
 * How much: a number and whether it's grams or one of the food's servings, as one field (MacroFactor's "3 sneetjes"
 * in the sheet's bottom bar). The labels are there for screen readers; the field reads as one amount.
 */
function AmountFields({ quantity, onQuantity, unit, onUnit, servings, onNewPortion, error, autoFocus = true }: AmountFieldsProps) {
    const id = useId();
    const value = unit.kind === "grams" ? "g" : `s:${unit.serving.name}`;
    return (
        <div className={`food-amount${error ? " has-error" : ""}`}>
            <div className="food-amount-field">
                <label className="sr-only" htmlFor={`${id}-q`}>{t("Amount")}</label>
                <input id={`${id}-q`} type="text" inputMode="decimal" autoComplete="off" value={quantity}
                    aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}
                    onChange={e => { const v = e.target.value.replace(/\s/g, ""); if (NUMBER_RE.test(v)) onQuantity(v); }}
                    autoFocus={autoFocus} onFocus={e => e.target.select()} />
                <Select bare id={`${id}-u`} aria-label={t("Unit")} value={value} onChange={v => {
                    if (v === "new") { onNewPortion?.(); return; }
                    const serving = servings.find(s => `s:${s.name}` === v);
                    onUnit(serving ? { kind: "serving", serving } : { kind: "grams" });
                }} options={[
                    { value: "g", label: "grams" },
                    ...servings.map(s => ({ value: `s:${s.name}`, label: `${t(s.name)} (${s.grams} g)` })),
                    // A food with no portion at all offers "piece", which asks once what one weighs.
                    ...(onNewPortion ? [{ value: "new", label: servings.length === 0 ? t("piece") : t("New portion…") }] : []),
                ]} />
            </div>
            {error && <span id={`${id}-error`} className="ui-field-hint error food-amount-error" role="alert">{error}</span>}
        </div>
    );
}

export default AmountFields;
