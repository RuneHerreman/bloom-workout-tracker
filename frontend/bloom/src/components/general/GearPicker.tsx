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
                <Sheet title="Your gear" anchor={btnRef} width={14.5} onClose={() => setOpen(false)}>
                    {options.length === 0 ? (
                        <p className="gear-menu-empty">No gear yet. Add your shoes, bike or belt in your profile.</p>
                    ) : (
                        <div className="gear-menu-list" role="group" aria-label="Your gear">
                            {options.map(g => {
                                const active = selected.includes(g);
                                return (
                                    <button
                                        key={g}
                                        type="button"
                                        role="checkbox"
                                        aria-checked={active}
                                        className={`gear-menu-option${active ? " active" : ""}`}
                                        onClick={() => toggle(g)}
                                    >
                                        <span className="gear-menu-check">{active && <Check size={11} />}</span>
                                        {g}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                    <NavLink to="/profile/training" className="gear-menu-manage" onClick={() => setOpen(false)}>
                        <Settings2 size={12} /> Manage gear
                    </NavLink>
                </Sheet>
            )}
        </div>
    );
}

export default GearPicker;
