import { useId, type ReactNode } from "react";

interface NumberFieldProps {
    label: string;
    unit: string;
    value: string;
    onChange: (value: string) => void;
    /** The problem with this field, shown right under it (and the field marked invalid). */
    error?: string | null;
    /** Shown after the label, e.g. "optional". */
    note?: string;
    /** A quiet line under the field, e.g. what the macros add up to. */
    hint?: ReactNode;
    /** The one field that matters most in a form (Calories in quick add): bigger. */
    big?: boolean;
    placeholder?: string;
    autoFocus?: boolean;
}

/** Digits with at most one decimal comma or point: anything else typed or pasted is ignored. */
const NUMBER_RE = /^\d*[.,]?\d*$/;

/**
 * A number typed as text (accepts "1,5"), with its unit inside the input: the tool-page field. Letters never land in
 * it, and its error sits right under it, tied to the input.
 */
function NumberField({ label, unit, value, onChange, note, error, hint, big, placeholder = "0", autoFocus }: NumberFieldProps) {
    const id = useId();
    const described = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
    return (
        <div className={`tool-field food-number${big ? " is-big" : ""}${error ? " has-error" : ""}`}>
            <label htmlFor={id}>{label}{note && <em>{note}</em>}</label>
            <span className="tool-input-unit">
                <input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder}
                    aria-invalid={error ? true : undefined} aria-describedby={described}
                    onChange={e => {
                        const next = e.target.value.replace(/\s/g, "");
                        if (NUMBER_RE.test(next)) onChange(next);
                    }} autoFocus={autoFocus} />
                <span aria-hidden>{unit}</span>
            </span>
            {error && <span id={`${id}-error`} className="food-field-error">{error}</span>}
            {hint && <span id={`${id}-hint`} className="food-field-hint">{hint}</span>}
        </div>
    );
}

export default NumberField;
