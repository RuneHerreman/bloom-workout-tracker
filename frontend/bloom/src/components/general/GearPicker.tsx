import Button from "../ui/Button.tsx";
import { useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { Check, Backpack, Settings2, X } from "../icons/index.tsx";
import Sheet from "../ui/Sheet.tsx";
import { metricPath } from "../../features/insights/metrics.ts";
import {t} from "../../i18n/index.ts";

interface GearPickerProps {
    /** Gear attached to this exercise. */
    selected: string[];
    /** The user's gear closet (from their profile). */
    available: string[];
    onChange: (gear: string[]) => void;
}

/**
 * Footer control for attaching gear (shoes, bike, belt…) to an exercise.
 * Selected gear shows as removable chips that open the item's own page; the button opens a picker
 * listing the user's gear closet.
 */
function GearPicker({ selected, available, onChange }: GearPickerProps) {
    const [open, setOpen] = useState(false);
    // Back (the phone gesture) closes it instead of leaving the page.
    const btnRef = useRef<HTMLButtonElement>(null);

    // Keep gear that was removed from the profile visible so it can still be detached.
    const options = [...available, ...selected.filter(g => !available.includes(g))];

    function toggle(item: string) {
        onChange(selected.includes(item) ? selected.filter(g => g !== item) : [...selected, item]);
    }

    return (
        <div className="gear-picker">
            {selected.map(g => (
                <span key={g} className="gear-chip">
                    <Link to={metricPath("gear", g)}><Backpack size={11} aria-hidden />{g}</Link>
                    <button type="button" tabIndex={-1} aria-label={t("Remove {g}", { g })} onClick={() => toggle(g)}>
                        <X size={10} />
                    </button>
                </span>
            ))}
            <Button variant="ghost" icon={<Backpack size={14} />}
                ref={btnRef}
                className="gear-picker-trigger"
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(o => !o)}
            >{selected.length ? t("Gear") : t("Add gear")}</Button>
            {open && (
                <Sheet title={t("Your gear")} anchor={btnRef} width={15} onClose={() => setOpen(false)} menu>
                    {options.length === 0 ? (
                        <p className="ui-menu-empty">{t("No gear yet. Add your shoes, bike or belt in your profile.")}</p>
                    ) : (
                        <ul className="ui-menu-list" role="group" aria-label={t("Your gear")}>
                            {options.map(g => {
                                const active = selected.includes(g);
                                return (
                                    <li key={g}>
                                        <button type="button" role="checkbox" aria-checked={active} className="ui-menu-item" onClick={() => toggle(g)}>
                                            <span className={`ui-menu-check${active ? " on" : ""}`} aria-hidden>{active && <Check size={12} />}</span>
                                            <span className="ui-menu-label">{g}</span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <NavLink to="/profile/training#gear" className="ui-menu-clear ui-menu-link" onClick={() => setOpen(false)}>
                        <Settings2 size={14} aria-hidden />{" "}<span className="ui-label">{t("Manage gear")}</span>
                    </NavLink>
                </Sheet>
            )}
        </div>
    );
}

export default GearPicker;
