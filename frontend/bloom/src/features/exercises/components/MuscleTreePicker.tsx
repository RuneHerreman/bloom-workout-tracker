import { useMemo, useState } from "react";
import { Check, ChevronDown, Minus, Plus, X } from "../../../components/icons/index.tsx";
import InfoHint from "../../../components/general/InfoHint.tsx";
import Chip from "../../../components/ui/Chip.tsx";
import { MUSCLE_HINTS, MUSCLE_TREE, areaOf, canonicalMuscle, inTree, normalizeMuscles } from "../muscles.ts";
import {t} from "../../../i18n/index.ts";

interface MuscleTreePickerProps {
    /** What's picked: areas on their own ("Back") and muscles ("Lats"); a muscle implies its area. */
    value: string[];
    onChange: (muscles: string[]) => void;
    /** Names outside the tree used by other custom exercises, offered under "Other". */
    otherSuggestions?: string[];
    error?: string | null;
}

type AreaState = "off" | "general" | "some" | "all";

/**
 * Body areas as rows that unfold to their muscles. Ticking an area means "the area in
 * general"; ticking a muscle ticks its area too; unticking an area clears it and its
 * muscles. Only what was picked is stored.
 */
function MuscleTreePicker({ value, onChange, otherSuggestions = [], error }: MuscleTreePickerProps) {
    const picked = useMemo(() => new Set(value), [value]);
    const stateOf = (area: string, muscles: string[]): AreaState => {
        const n = muscles.filter(m => picked.has(m)).length;
        if (n > 0 && n === muscles.length) return "all";
        if (n > 0) return "some";
        return picked.has(area) ? "general" : "off";
    };
    const [open, setOpen] = useState<Set<string>>(() => new Set(value.filter(inTree).map(areaOf)));
    const [other, setOther] = useState("");

    const setOpenArea = (area: string, isOpen: boolean) =>
        setOpen(prev => { const next = new Set(prev); if (isOpen) next.add(area); else next.delete(area); return next; });

    function toggleArea(area: string, muscles: string[]) {
        if (stateOf(area, muscles) === "off") {
            onChange(normalizeMuscles([...value, area]));
            setOpenArea(area, true);
        } else {
            onChange(value.filter(m => m !== area && !muscles.includes(m)));
        }
    }

    function toggleMuscle(muscle: string) {
        onChange(picked.has(muscle) ? value.filter(m => m !== muscle) : normalizeMuscles([...value, muscle]));
    }

    const others = value.filter(m => !inTree(m));
    const otherQuery = other.trim().toLowerCase();
    const otherPicks = otherSuggestions
        .filter(m => !inTree(m) && !picked.has(m))
        .filter(m => !otherQuery || m.toLowerCase().includes(otherQuery))
        .slice(0, 8);

    function addOther(raw: string) {
        const m = canonicalMuscle(raw.replace(/\s+/g, " "));
        if (!m) return;
        const known = otherSuggestions.find(s => s.toLowerCase() === m.toLowerCase());
        const name = inTree(m) ? m : known ?? m.charAt(0).toUpperCase() + m.slice(1);
        onChange(normalizeMuscles([...value, name]));
        if (inTree(name)) setOpenArea(areaOf(name), true);
        setOther("");
    }

    return (
        <fieldset className="ui-field muscle-tree">
            <legend className="ui-field-label">{t("Muscles")}{" "}<InfoHint label={t("About muscles")}>{t("Tick an area for the area in general, or open it to pick muscles.")}</InfoHint></legend>
            <ul className="muscle-tree-areas">
                {MUSCLE_TREE.map(({ area, muscles }) => {
                    const state = stateOf(area, muscles);
                    const isOpen = open.has(area);
                    const chosen = muscles.filter(m => picked.has(m));
                    // An area without muscles (Chest) is just on or off: nothing to sum up.
                    const summary = !muscles.length ? "" : state === "general" ? t("In general") : chosen.join(", ");
                    return (
                        <li key={area} className={`muscle-tree-area ${state}${isOpen ? " open" : ""}`}>
                            <div className="muscle-tree-row">
                                <button
                                    type="button"
                                    role="checkbox"
                                    aria-checked={state === "off" ? false : state === "some" ? "mixed" : true}
                                    className="muscle-tree-check"
                                    onClick={() => toggleArea(area, muscles)}
                                >
                                    <span className="muscle-tree-box" aria-hidden>
                                        {state === "some" ? <Minus size={12} /> : state !== "off" ? <Check size={12} /> : null}
                                    </span>
                                    <span className="muscle-tree-name">{area}</span>
                                    {summary && <span className="muscle-tree-summary">{summary}</span>}
                                </button>
                                {muscles.length > 0 && <button
                                    type="button"
                                    className="muscle-tree-expand"
                                    aria-expanded={isOpen}
                                    aria-label={isOpen ? t("Hide muscles in {area}", { area }) : t("Show muscles in {area}", { area })}
                                    onClick={() => setOpenArea(area, !isOpen)}
                                >
                                    <ChevronDown size={16} />
                                </button>}
                            </div>
                            {isOpen && muscles.length > 0 && (
                                <div className="muscle-tree-muscles">
                                    {muscles.map(m => (
                                        <button
                                            key={m}
                                            type="button"
                                            role="checkbox"
                                            aria-checked={picked.has(m)}
                                            className={`ui-chip muscle-tree-muscle${picked.has(m) ? " selected" : ""}`}
                                            title={MUSCLE_HINTS[m]}
                                            onClick={() => toggleMuscle(m)}
                                        >
                                            {picked.has(m) ? <Check size={13} aria-hidden /> : <Plus size={13} aria-hidden />}
                                            <span>{m}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </li>
                    );
                })}
                <li className="muscle-tree-other">
                    <div className="muscle-tree-other-box">
                        {others.map(m => (
                            <span key={m} className="ui-chip selected muscle-tree-tag">
                                {m}
                                <button type="button" aria-label={t("Remove {m}", { m })} onClick={() => onChange(value.filter(x => x !== m))}><X size={12} /></button>
                            </span>
                        ))}
                        <input
                            className="muscle-tree-other-input"
                            value={other}
                            placeholder={others.length ? "" : t("Other muscle, e.g. neck")}
                            aria-label={t("Add a muscle that isn't listed")}
                            onChange={e => setOther(e.target.value)}
                            onKeyDown={e => {
                                if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addOther(other); }
                                if (e.key === "Backspace" && other === "" && others.length) onChange(value.filter(x => x !== others[others.length - 1]));
                            }}
                        />
                    </div>
                    {otherPicks.length > 0 && (
                        <div className="muscle-tree-picks">
                            {otherPicks.map(m => <Chip key={m} icon={<Plus size={12} aria-hidden />} onClick={() => addOther(m)}>{m}</Chip>)}
                        </div>
                    )}
                </li>
            </ul>
            {error && <small className="ui-field-hint error">{error}</small>}
        </fieldset>
    );
}

export default MuscleTreePicker;
