import type { KeyboardEvent } from "react";
import "./charts.css";
import {t} from "../../i18n/index.ts";

export interface StageShareSegment {
    key: string;
    label: string;
    color: string;
    min: number;
}

interface StageShareProps {
    segments: StageShareSegment[];
    /** Bedtime and wake time as clock text ("23:22"), shown at the bar's ends; null when unknown. */
    from: string | null;
    to: string | null;
    selected: number | null;
    onSelect: (index: number | null) => void;
    label: string;
}

/**
 * A night whose stages are only known as totals: one bar from bedtime to wake time, split by each stage's share.
 * Not a hypnogram: the order through the night wasn't recorded, and the note under the bar says so. Hover, tap or
 * the arrow keys pick a stage; the page's header shows it.
 */
function StageShare({ segments, from, to, selected, onSelect, label }: StageShareProps) {
    const total = segments.reduce((entry, s) => entry + s.min, 0) || 1;
    function onKey(e: KeyboardEvent<HTMLDivElement>) {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        const step = e.key === "ArrowRight" ? 1 : -1;
        onSelect(selected == null ? (step > 0 ? 0 : segments.length - 1) : (selected + step + segments.length) % segments.length);
    }
    return (
        <div className="stage-share">
            <div className="stage-share-bar" role="img" aria-label={label} tabIndex={0} onKeyDown={onKey}
                onPointerLeave={() => onSelect(null)} onBlur={() => onSelect(null)}>
                {segments.map((s, i) => (
                    <span key={s.key} className={`stage-share-seg${selected === i ? " on" : ""}${selected != null && selected !== i ? " dim" : ""}`}
                        style={{ flexGrow: s.min / total, background: s.color }}
                        onPointerEnter={() => onSelect(i)} onPointerDown={() => onSelect(i)} />
                ))}
            </div>
            <div className="stage-share-axis" aria-hidden>
                <span>{from ?? ""}</span>
                <span>{to ?? ""}</span>
            </div>
            <p className="stage-share-note">{t("Your source sent this night's totals only, so the order of the stages isn't shown.")}</p>
        </div>
    );
}

export default StageShare;
