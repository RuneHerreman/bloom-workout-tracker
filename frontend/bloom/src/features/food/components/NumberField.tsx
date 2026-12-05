interface NumberFieldProps {
    label: string;
    unit: string;
    value: string;
    onChange: (value: string) => void;
    /** Shown after the label, e.g. "optional". */
    note?: string;
    placeholder?: string;
    autoFocus?: boolean;
}

/** A number typed as text (accepts "1,5"), with its unit inside the input: the tool-page field. */
function NumberField({ label, unit, value, onChange, note, placeholder = "0", autoFocus }: NumberFieldProps) {
    return (
        <label className="tool-field">
            <span>{label}{note && <em>{note}</em>}</span>
            <span className="tool-input-unit">
                <input type="text" inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder}
                    onChange={e => onChange(e.target.value)} autoFocus={autoFocus} />
                <span aria-hidden>{unit}</span>
            </span>
        </label>
    );
}

export default NumberField;
