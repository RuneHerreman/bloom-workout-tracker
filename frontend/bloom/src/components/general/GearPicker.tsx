import { useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { Check, Backpack, Settings2, X } from "lucide-react";
import Sheet from "../ui/Sheet.tsx";
import { useBackCloses } from "../../hooks/useBackCloses.ts";

interface GearPickerProps {
    /** Gear attached to this exercise. */
    selected: string[];
    /** The user's gear closet (from their profile). */
    available: string[];
    onChange: (gear: string[]) => void;
}

/**
 * Footer control for attaching gear (shoes, bike, belt…) to an exercise.
 * Selected gear shows as removable chips; the button opens a picker
 * listing the user's gear closet.
 */
function GearPicker({ selected, available, onChange }: GearPickerProps) {
    const [open, setOpen] = useState(false);
    // Back (the phone gesture) closes it instead of leaving the page.
    useBackCloses(() => setOpen(false), open);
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
                    <Backpack size={11} aria-hidden />
                    {g}
                    <button type="button" tabIndex={-1} aria-label={`Remove ${g}`} onClick={() => toggle(g)}>
                        <X size={10} />
                    </button>
                </span>
            ))}
            <button
                ref={btnRef}
                type="button"
                className="button-component modern gear-picker-trigger"
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(o => !o)}
            >
                <Backpack size={14} />
                {selected.length ? "Gear" : "Add gear"}
            </button>
            {open && (
                <Sheet title="Your gear" anchor={btnRef} width={15} onClose={() => setOpen(false)} menu>
                    {options.length === 0 ? (
                        <p className="ui-menu-empty">No gear yet. Add your shoes, bike or belt in your profile.</p>
                    ) : (
                        <ul className="ui-menu-list" role="group" aria-label="Your gear">
                            {options.map(g => {
                                const active = selected.includes(g);
                                return (
                                    <li key={g}>
                                        <button type="button" role="checkbox" aria-checked={active} className="ui-menu-item" onClick={() => toggle(g)}>
                                            <span className={`ui-menu-check${active ? " on" : ""}`} aria-hidden>{active && <Check size={12} strokeWidth={3} />}</span>
                                            <span className="ui-menu-label">{g}</span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <NavLink to="/profile/training#gear" className="ui-menu-clear ui-menu-link" onClick={() => setOpen(false)}>
                        <Settings2 size={14} aria-hidden /> Manage gear
                    </NavLink>
                </Sheet>
            )}
        </div>
    );
}

export default GearPicker;
