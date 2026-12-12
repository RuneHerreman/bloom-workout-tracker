import { useId, type ReactNode } from "react";
import InfoHint from "../general/InfoHint.tsx";
import Switch from "./Switch.tsx";
import "./ui.css";

interface SettingRowProps {
    label: ReactNode;
    /** One short line under the label. */
    hint?: ReactNode;
    /** An (i) after the label for the longer story. */
    info?: ReactNode;
    /** The control on the right: a `Select`, `Segmented`, button, … Use `checked`/`onChange` for a switch. */
    control?: ReactNode | ((labelId: string) => ReactNode);
    checked?: boolean;
    onChange?: (checked: boolean) => void;
    disabled?: boolean;
    /** Puts the control under the label (wide controls on phones). */
    stacked?: boolean;
    icon?: ReactNode;
}

/** One setting: its name (and a short hint) on the left, its control on the right. Rows in a `Card` get hairlines between them. */
function SettingRow({ label, hint, info, control, checked, onChange, disabled, stacked, icon }: SettingRowProps) {
    const id = useId();
    const labelId = `${id}-label`;
    const right = checked !== undefined && onChange
        ? <Switch checked={checked} onChange={onChange} labelledBy={labelId} disabled={disabled} />
        : typeof control === "function" ? control(labelId) : control;
    return (
        <div className={`ui-setting${stacked ? " stacked" : ""}`}>
            {icon && <span className="ui-setting-icon" aria-hidden>{icon}</span>}
            <div className="ui-setting-text">
                <span className="ui-setting-label">
                    <span id={labelId}>{label}</span>
                    {info && <InfoHint title={typeof label === "string" ? label : undefined}>{info}</InfoHint>}
                </span>
                {hint && <span className="ui-setting-hint">{hint}</span>}
            </div>
            {right && <div className="ui-setting-control">{right}</div>}
        </div>
    );
}

export default SettingRow;
