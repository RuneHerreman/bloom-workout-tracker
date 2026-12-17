import { useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { describeSessionRpe, SESSION_RPE_ANCHORS, SESSION_RPE_VALUES } from "../sessionRpe.ts";
import {t} from "../../../i18n/index.ts";

interface SessionRpePickerProps {
    /** Accessible name of the group (the visible heading's id). */
    labelledBy?: string;
    /** Used as the group's name when there is no visible heading to point at. */
    label?: string;
    value: number | null;
    /** `picked` is true for a click/tap or Enter, false while stepping through with the arrow keys. */
    onChange: (value: number, picked: boolean) => void;
}

/** How warm and tall a step is drawn, 0 (rest) to 1 (maximal); drives the bars in logbook.css. */
const intensity = (n: number) => ({ "--rpe-i": n / 10 }) as CSSProperties;

/**
 * Foster's CR-10 as the signal meter of the summary tile, grown big enough to pick from: 0-10 as one radiogroup of
 * rising bars. Hovering or focusing a bar lights the meter up to it; the line underneath names that number.
 */
function SessionRpePicker({ labelledBy, label, value, onChange }: SessionRpePickerProps) {
    const refs = useRef<(HTMLButtonElement | null)[]>([]);
    const [preview, setPreview] = useState<number | null>(null);
    // Roving tabindex: the picked value is the tab stop, or the first bar while nothing is picked.
    const tabStop = value ?? 0;
    const shown = preview ?? value;

    function onKeyDown(e: KeyboardEvent, current: number) {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onChange(current, true);
            return;
        }
        const last = SESSION_RPE_VALUES.length - 1;
        const next = e.key === "ArrowRight" || e.key === "ArrowUp" ? Math.min(current + 1, last)
            : e.key === "ArrowLeft" || e.key === "ArrowDown" ? Math.max(current - 1, 0)
            : e.key === "Home" ? 0
            : e.key === "End" ? last
            : null;
        if (next === null) return;
        e.preventDefault();
        refs.current[next]?.focus();
        onChange(next, false);
    }

    return (
        <div className="rpe-picker-wrap">
            <div className="rpe-picker" role="radiogroup" aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : label} onMouseLeave={() => setPreview(null)}>
                {SESSION_RPE_VALUES.map(n => {
                    const anchor = SESSION_RPE_ANCHORS[n];
                    const lit = shown !== null && n <= shown;
                    return (
                        <button
                            key={n}
                            ref={el => { refs.current[n] = el; }}
                            type="button"
                            role="radio"
                            aria-checked={value === n}
                            // Starts with the visible number, so the visible text is part of the accessible name.
                            aria-label={anchor ? `${n}, ${anchor}` : undefined}
                            tabIndex={n === tabStop ? 0 : -1}
                            style={intensity(n)}
                            className={`rpe-option${lit ? " lit" : ""}${value === n ? " active" : ""}`}
                            onClick={() => onChange(n, true)}
                            onKeyDown={e => onKeyDown(e, n)}
                            onMouseEnter={() => setPreview(n)}
                            onFocus={() => setPreview(n)}
                            onBlur={() => setPreview(null)}
                        >
                            <span className="rpe-bar" aria-hidden />
                            <span className="rpe-num">{n}</span>
                        </button>
                    );
                })}
            </div>
            <p className="rpe-caption" aria-live="polite">
                {shown === null
                    ? t("Pick the bar that fits the whole session.")
                    : <><strong>{shown}</strong> {describeSessionRpe(shown)}</>}
            </p>
        </div>
    );
}

export default SessionRpePicker;
