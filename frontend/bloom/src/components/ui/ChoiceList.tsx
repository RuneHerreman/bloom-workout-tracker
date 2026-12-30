import { useId } from "react";
import { Check } from "../icons/index.tsx";
import "./ui.css";

interface ChoiceListProps<T extends string> {
    /** What is chosen; names the group. */
    label: string;
    options: readonly { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
}

/** One of a few written-out options, all in view: for a choice whose options are too long for `Segmented`. */
function ChoiceList<T extends string>({ label, options, value, onChange }: ChoiceListProps<T>) {
    const name = useId();
    return (
        <fieldset className="ui-choices">
            <legend className="ui-choices-label">{label}</legend>
            {options.map(o => (
                <label key={o.value} className="ui-menu-item">
                    <input type="radio" className="sr-only" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
                    <span className={`ui-menu-check radio${o.value === value ? " on" : ""}`} aria-hidden>{o.value === value && <Check size={12} />}</span>
                    <span>{o.label}</span>
                </label>
            ))}
        </fieldset>
    );
}

export default ChoiceList;
