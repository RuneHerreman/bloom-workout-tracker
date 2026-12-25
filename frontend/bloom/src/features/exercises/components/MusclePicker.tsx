import { useState } from "react";
import InfoHint from "../../../components/general/InfoHint.tsx";
import AddChip from "../../../components/ui/AddChip.tsx";
import Chip from "../../../components/ui/Chip.tsx";
import Input from "../../../components/ui/Input.tsx";
import BodyFigures, { type MuscleShape } from "./BodyFigures.tsx";
import { MUSCLE_HINTS, MUSCLE_TREE, canonicalMuscle, inTree, isArea, normalizeMuscles } from "../muscles.ts";
import {t} from "../../../i18n/index.ts";

interface MusclePickerProps {
    /** What's picked: areas on their own ("Back") and muscles ("Lats"); a muscle implies its area. */
    value: string[];
    /** The ones it mainly works: darker on the body. */
    main: string[];
    onChange: (muscles: string[]) => void;
    /** Names outside the tree used by other custom exercises. */
    otherSuggestions?: string[];
    error?: string | null;
}

/** Tap the body or a name: a row per area, the whole area first, then its muscles. Only what was picked is stored. */
function MusclePicker({ value, main, onChange, otherSuggestions = [], error }: MusclePickerProps) {
    const [adding, setAdding] = useState(false);
    const [other, setOther] = useState("");
    const has = (m: string) => value.includes(m);

    const areaWith = (muscle: string) => MUSCLE_TREE.find(a => a.muscles.includes(muscle))?.area;
    function toggle(name: string) {
        if (has(name)) return onChange(value.filter(m => m !== name));
        // The whole area replaces its muscles, and a muscle narrows its area down.
        const inside = MUSCLE_TREE.find(a => a.area === name)?.muscles ?? [];
        onChange(normalizeMuscles([...value.filter(m => !inside.includes(m) && m !== areaWith(name)), name]));
    }

    function shape(names: string[]): MuscleShape {
        const finest = names.length > 1 ? names.filter(n => !isArea(n)) : names;
        const picked = finest.filter(has);
        const on = names.some(has);
        return {
            title: finest.join(", "),
            className: `pick${on ? (names.some(n => main.includes(n)) ? " main" : " on") : ""}`,
            onClick: () => (picked.length ? onChange(value.filter(m => !picked.includes(m))) : toggle(finest[0])),
        };
    }

    const others = value.filter(m => !inTree(m));
    const query = other.trim().toLowerCase();
    const known = adding ? otherSuggestions.filter(m => !inTree(m) && !has(m) && m.toLowerCase().includes(query)).slice(0, 6) : [];

    function addOther(raw: string) {
        const m = canonicalMuscle(raw.replace(/\s+/g, " "));
        setAdding(false);
        setOther("");
        if (!m) return;
        const name = inTree(m) ? m : otherSuggestions.find(s => s.toLowerCase() === m.toLowerCase()) ?? m.charAt(0).toUpperCase() + m.slice(1);
        if (!has(name)) toggle(name);
    }

    return (
        <fieldset className="ui-field muscle-pick">
            <legend className="ui-field-label">{t("Muscles")}{" "}<InfoHint label={t("About muscles")}>{t("Tap the body or a name. The first name in each row is the whole area.")}</InfoHint></legend>
            <div className="muscle-pick-body">
                <BodyFigures shape={shape} decorative />
                <ul className="muscle-pick-areas">
                    {MUSCLE_TREE.map(({ area, muscles }) => (
                        <li key={area}>
                            {[area, ...muscles].map(m => <Chip key={m} selected={has(m)} title={MUSCLE_HINTS[m]} onClick={() => toggle(m)}>{m}</Chip>)}
                        </li>
                    ))}
                    <li className="muscle-pick-other">
                        {others.map(m => <Chip key={m} selected onClick={() => toggle(m)}>{m}</Chip>)}
                        {adding ? (
                            <Input autoFocus size="sm" value={other} maxLength={50} placeholder={t("e.g. Neck")} aria-label={t("Add a muscle that isn't listed")}
                                onChange={e => setOther(e.target.value)}
                                onBlur={e => { if (!e.relatedTarget?.closest(".muscle-pick-other")) addOther(other); }}
                                onKeyDown={e => {
                                    if (e.key === "Enter") { e.preventDefault(); addOther(other); }
                                    if (e.key === "Escape") { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setAdding(false); setOther(""); }
                                }} />
                        ) : <AddChip onClick={() => setAdding(true)}>{t("Other")}</AddChip>}
                        {known.map(m => <AddChip key={m} onClick={() => addOther(m)}>{m}</AddChip>)}
                    </li>
                </ul>
            </div>
            {error && <small className="ui-field-hint error">{error}</small>}
        </fieldset>
    );
}

export default MusclePicker;
