import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import Sheet from "../../components/ui/Sheet.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { t } from "../../i18n/index.ts";
import { LEVEL_NAMES, levelOf, type Standards } from "./level.ts";
import "./levels.css";

interface LevelMarkProps {
    /** What the level is of: "Bench Press", "5 km". */
    title: string;
    value: number;
    standards: Standards;
    format: (v: number) => string;
    /** How far to the next level: "8.1 kg", "0:45". */
    formatGap: (v: number) => string;
    /** Under "You": which of your numbers this is. */
    source: string;
    /** Who you're next to, in one sentence. */
    compared: string;
    /** Orange, as cardio is everywhere. */
    cardio?: boolean;
}

/** Your level under a number: five dashes and its name. A tap shows the levels and where you are between them. */
export default function LevelMark({ title, value, standards, format, formatGap, source, compared, cardio }: LevelMarkProps) {
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLButtonElement>(null);
    const methods = useFeature("trainingScience");
    const at = levelOf(value, standards);
    const gap = at < 4 ? Math.abs(standards.cuts[at] - value) : null;
    const row = (i: number) => (
        <li key={i} className={i <= at ? "reached" : undefined}>
            <span>{LEVEL_NAMES[i]}</span>
            {i > 0 && <span className="level-from">{format(standards.cuts[i - 1])}</span>}
        </li>
    );
    return (
        <>
            <button ref={anchor} type="button" className={`level-mark${cardio ? " level-cardio" : ""}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                <span className="level-dashes" aria-hidden>{LEVEL_NAMES.map((n, i) => <i key={n} className={i <= at ? "on" : undefined} />)}</span>
                {LEVEL_NAMES[at]}
            </button>
            {open && (
                <Sheet title={title} anchor={anchor} onClose={() => setOpen(false)} width={19}>
                    <div className={`level-sheet${cardio ? " level-cardio" : ""}`}>
                        <p className="level-head">
                            <strong>{LEVEL_NAMES[at]}</strong>
                            {gap != null && <span>{t("{gap} to {level}", { gap: formatGap(gap), level: LEVEL_NAMES[at + 1] })}</span>}
                        </p>
                        <ol className="level-ladder" reversed>
                            {[4, 3, 2, 1, 0].filter(i => i > at).map(row)}
                            <li className="reached you">
                                <span>{t("You")}<small>{source}</small></span>
                                <span className="level-from">{format(value)}</span>
                            </li>
                            {[4, 3, 2, 1, 0].filter(i => i <= at).map(row)}
                        </ol>
                        <p className="level-compared">{compared}{methods && <> <Link className="widget-link" to="/methods#peer-norms">{t("About these tables")}</Link></>}</p>
                    </div>
                </Sheet>
            )}
        </>
    );
}
