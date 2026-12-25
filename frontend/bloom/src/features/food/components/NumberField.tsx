import type { ReactNode } from "react";
import Field from "../../../components/ui/Field.tsx";
import Input from "../../../components/ui/Input.tsx";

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
    placeholder?: string;
    autoFocus?: boolean;
}

/** Digits with at most one decimal comma or point: anything else typed or pasted is ignored. */
const NUMBER_RE = /^\d*[.,]?\d*$/;

/**
 * A number typed as text (accepts "1,5"), with its unit inside the input. Letters never land in it.
 */
function NumberField({ label, unit, value, onChange, note, error, hint, placeholder = "0", autoFocus }: NumberFieldProps) {
    return (
        <Field label={note ? <>{label} <em>{note}</em></> : label} error={error} hint={hint}>
            <Input type="text" inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder} suffix={unit || undefined} autoFocus={autoFocus}
                onChange={e => {
                    const next = e.target.value.replace(/\s/g, "");
                    if (NUMBER_RE.test(next)) onChange(next);
                }} />
        </Field>
    );
}

export default NumberField;
