import { useRef } from "react";
import type { KeyboardEvent } from "react";
import { describeSessionRpe, SESSION_RPE_ANCHORS, SESSION_RPE_LEGEND, SESSION_RPE_VALUES } from "../sessionRpe.ts";

interface SessionRpePickerProps {
    /** Accessible name of the group (the visible heading's id). */
    labelledBy: string;
    value: number | null;
    onChange: (value: number) => void;
    disabled?: boolean;
}

/** Foster's CR-10 as a radiogroup: 0-10, the anchors named below (and in each button's accessible name). */
function SessionRpePicker({ labelledBy, value, onChange, disabled }: SessionRpePickerProps) {
    const refs = useRef<(HTMLButtonElement | null)[]>([]);
    // Roving tabindex: the picked value is the tab stop, or the first button while nothing is picked.
    const tabStop = value ?? 0;

    function onKeyDown(e: KeyboardEvent, current: number) {
        const last = SESSION_RPE_VALUES.length - 1;
        const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? Math.min(current + 1, last)
            : e.key === "ArrowLeft" || e.key === "ArrowUp" ? Math.max(current - 1, 0)
            : e.key === "Home" ? 0
            : e.key === "End" ? last
            : null;
        if (next === null) return;
        e.preventDefault();
        refs.current[next]?.focus();
        onChange(next);
    }

    return (
        <div className="rpe-picker-wrap">
            <div className="rpe-picker" role="radiogroup" aria-labelledby={labelledBy}>
                {SESSION_RPE_VALUES.map(n => {
                    const anchor = SESSION_RPE_ANCHORS[n];
                    return (
                        <button
                            key={n}
                            ref={el => { refs.current[n] = el; }}
                            type="button"
                            role="radio"
                            aria-checked={value === n}
                            // Starts with the visible number, so the visible text is part of the accessible name.
                            aria-label={anchor ? `${n}, ${anchor}` : undefined}
                            title={anchor ?? describeSessionRpe(n)}
                            tabIndex={n === tabStop ? 0 : -1}
                            disabled={disabled}
                            className={`rpe-option${value === n ? " active" : ""}`}
                            onClick={() => onChange(n)}
                            onKeyDown={e => onKeyDown(e, n)}
                        >
                            {n}
                        </button>
                    );
                })}
            </div>
            <p className="rpe-caption" aria-live="polite">
                {value === null
                    ? SESSION_RPE_LEGEND
                    : <><strong>{value}</strong> · {describeSessionRpe(value)}</>}
            </p>
        </div>
    );
}

export default SessionRpePicker;
