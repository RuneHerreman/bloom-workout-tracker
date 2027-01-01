import { useRef, useState } from "react";
import { Check } from "../../../components/icons/index.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import type { SetMarker } from "../api.ts";
import { MARKERS, markerShort } from "../logbookUtils.ts";
import {t} from "../../../i18n/index.ts";

interface SetMarkerButtonProps {
    marker: SetMarker | null | undefined;
    /** Working-set number shown when no marker is set. */
    number: number;
    /** A cardio set takes other types than a lifting one. */
    cardio?: boolean;
    onChange: (marker: SetMarker | null) => void;
}

function SetMarkerButton({ marker, number, cardio = false, onChange }: SetMarkerButtonProps) {
    const [open, setOpen] = useState(false);
    // Back (the phone gesture) closes it instead of leaving the page.
    const btnRef = useRef<HTMLButtonElement>(null);
    const short = markerShort(marker);
    const current = MARKERS.find(m => m.value === (marker ?? null)) ?? MARKERS[0]!;

    return (
        <div className="set-marker-cell">
            <button
                ref={btnRef}
                type="button"
                tabIndex={-1}
                className={`set-marker-btn${short ? ` marker-${short.toLowerCase()}` : ""}`}
                title={t("{label} — click to change set type", { label: current.label })}
                aria-label={t("{value}, set type {label}. Change set type", { value: short ?? number, label: current.label })}
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(o => !o)}
            >
                {short ?? number}
            </button>
            {open && (
                <Sheet title={t("Set type")} anchor={btnRef} width={15} onClose={() => setOpen(false)}>
                    <div className="set-marker-list" role="radiogroup" aria-label={t("Set type")}>
                        {MARKERS.filter(m => !m.on || m.value === marker || m.on === (cardio ? "cardio" : "lifting")).map(m => {
                            const active = (marker ?? null) === m.value;
                            return (
                                <button
                                    key={m.short}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    className={`set-marker-option${active ? " active" : ""}`}
                                    onClick={() => { onChange(m.value); setOpen(false); }}
                                >
                                    <span className={`set-marker-chip${m.value ? ` marker-${m.short.toLowerCase()}` : ""}`}>
                                        {m.value ? m.short : number}
                                    </span>
                                    <span className="set-marker-option-text">
                                        <span className="set-marker-option-label">{m.label}</span>
                                        <span className="set-marker-option-hint">{m.hint}</span>
                                    </span>
                                    {active && <Check size={13} className="set-marker-option-check" />}
                                </button>
                            );
                        })}
                    </div>
                </Sheet>
            )}
        </div>
    );
}

export default SetMarkerButton;
