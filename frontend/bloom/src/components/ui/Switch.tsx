import "./ui.css";

interface SwitchProps {
    checked: boolean;
    onChange: (checked: boolean) => void;
    /** The id of the visible label that names it. */
    labelledBy?: string;
    /** Or a name, when there is no visible label. */
    label?: string;
    disabled?: boolean;
}

/** An on/off switch (`role="switch"`), usually inside a `SettingRow`. */
function Switch({ checked, onChange, labelledBy, label, disabled }: SwitchProps) {
    return (
        <button type="button" role="switch" className="ui-switch" aria-checked={checked}
            aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : label} disabled={disabled} onClick={() => onChange(!checked)}>
            <span className="ui-switch-thumb" aria-hidden />
        </button>
    );
}

export default Switch;
