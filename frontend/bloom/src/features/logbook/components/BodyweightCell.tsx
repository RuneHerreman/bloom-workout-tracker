import { useState, type KeyboardEvent } from "react";
import type { LoggedSet } from "../api.ts";
import {t} from "../../../i18n/index.ts";

interface BodyweightCellProps {
    set: LoggedSet;
    /** Names the field for screen readers. */
    label: (field: string) => string;
    onChange: (weight: number | null) => void;
}

/**
 * The weight of a bodyweight exercise: an amount, added or assisted. Type a − for assisted; phone keypads have no
 * minus, so on touch screens a + / − button does it (with a mouse it only shows while assisted).
 */
function BodyweightCell({ set, label, onChange }: BodyweightCellProps) {
    const shown = set.weight ?? set.hint?.weight ?? 0;
    // Remembers the sign while there's no amount to carry it.
    const [minus, setMinus] = useState(shown < 0);
    const [editing, setEditing] = useState(false);
    const assisted = shown === 0 ? minus : shown < 0;
    const signed = (amount: number, below: boolean) => (amount === 0 ? 0 : below ? -amount : amount);

    function setSign(below: boolean) {
        setMinus(below);
        if (shown !== 0) onChange(signed(Math.abs(shown), below));
    }

    function handleKey(e: KeyboardEvent) {
        if (e.key !== "-" && e.key !== "+") return;
        e.preventDefault();
        setSign(e.key === "-");
    }

    function handleChange({ value, validity }: HTMLInputElement) {
        // Android keyboards and pasting send no key for the minus, so it can also arrive as text: "-" (bad input) or "-20".
        if (validity.badInput) return setMinus(true);
        if (value === "") return onChange(null);
        const below = assisted || Number(value) < 0;
        setMinus(below);
        onChange(signed(Math.abs(Number(value)), below));
    }

    return (
        <div className="weight-cell bodyweight-cell">
            <button
                type="button"
                className={`weight-sign${assisted ? " assisted" : ""}`}
                aria-label={label(assisted ? t("assisted, switch to added weight") : t("added weight, switch to assisted"))}
                onClick={() => setSign(!assisted)}
            >
                <span aria-hidden>{assisted ? "−" : "+"}</span>
            </button>
            <input
                type="number"
                inputMode="decimal"
                enterKeyHint="next"
                step="any"
                min={0}
                aria-label={label(assisted ? t("assistance in kg") : t("added weight in kg"))}
                // Nothing added reads as body weight ("BW"), not as a load of 0 kg.
                value={set.weight == null || (set.weight === 0 && !editing) ? "" : Math.abs(set.weight)}
                placeholder={set.hint?.weight ? String(Math.abs(set.hint.weight)) : t("BW")}
                onFocus={e => { setEditing(true); e.target.select(); }}
                onBlur={() => setEditing(false)}
                onKeyDown={handleKey}
                onChange={e => handleChange(e.target)}
            />
            {(set.weight || set.hint?.weight) ? <span className="unit-label" aria-hidden>kg</span> : null}
        </div>
    );
}

export default BodyweightCell;
