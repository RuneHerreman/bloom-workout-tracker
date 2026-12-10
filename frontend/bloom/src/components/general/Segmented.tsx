/**
 * The shared segmented control: a tray, the picked option lifted (`.segmented` in insights-shared.css), as radios.
 * `fill` stretches it to its container with equal options (a form field, a sheet's toolbar); `size="sm"` is the
 * compact one for a section head.
 */
function Segmented<T extends string>({ label, options, value, onChange, size, fill, className }: {
    label: string;
    options: readonly { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
    size?: "sm";
    fill?: boolean;
    className?: string;
}) {
    const cls = ["segmented", size === "sm" && "segmented-sm", fill && "segmented-fill", className].filter(Boolean).join(" ");
    return (
        <div className={cls} role="radiogroup" aria-label={label}>
            {options.map(o => (
                <button key={o.value} type="button" role="radio" aria-checked={value === o.value}
                    className={`segmented-item${value === o.value ? " active" : ""}`} onClick={() => onChange(o.value)}>
                    {o.label}
                </button>
            ))}
        </div>
    );
}

export default Segmented;
