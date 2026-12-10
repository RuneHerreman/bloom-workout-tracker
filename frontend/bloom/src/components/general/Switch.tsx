interface SwitchProps {
    checked: boolean;
    onChange: (checked: boolean) => void;
    /** The id of the visible label that names it. */
    labelledBy: string;
    disabled?: boolean;
}

/** An on/off switch (`role="switch"`), named by a visible label elsewhere in the row. */
function Switch({ checked, onChange, labelledBy, disabled }: SwitchProps) {
    return (
        <button type="button" role="switch" className="profile-switch" aria-checked={checked}
            aria-labelledby={labelledBy} disabled={disabled} onClick={() => onChange(!checked)}>
            <span className="profile-switch-thumb" aria-hidden />
        </button>
    );
}

export default Switch;
