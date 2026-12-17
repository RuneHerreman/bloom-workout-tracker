import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Sheet from "../../../components/ui/Sheet.tsx";
import SessionRpePicker from "./SessionRpePicker.tsx";
import { describeSessionRpe, SESSION_RPE_ANCHORS, SESSION_RPE_TICKS, SESSION_RPE_VALUES } from "../sessionRpe.ts";
import {t} from "../../../i18n/index.ts";

interface SessionEffortStatProps {
    value: number | null;
    /** Right after saving a session: opens by itself, asks, and offers Skip. */
    prompt: boolean;
    onRate: (value: number | null) => void;
    /** The prompt has been answered or skipped. */
    onDone: () => void;
}

/** The signal bars: one per step 1-10, lit up to the rating, warming towards 10. */
function EffortMeter({ value }: { value: number }) {
    return (
        <span className="rpe-meter" aria-hidden>
            {SESSION_RPE_VALUES.slice(1).map(n => (
                <span key={n} className={n <= value ? "on" : undefined} style={{ "--rpe-i": n / 10 } as CSSProperties} />
            ))}
        </span>
    );
}

/**
 * Session RPE (Foster's CR-10) as one tile of the session summary: the rating with its signal bars, or "Rate".
 * Tapping it opens a small popover on wide screens and a bottom sheet with a slider on phones.
 * Foster's protocol asks about 30 minutes after the session, so the rating isn't coloured by its last, hardest
 * minutes; Bloom asks as soon as the session is saved. (Deviation to be documented on /methods.)
 */
function SessionEffortStat({ value, prompt, onRate, onDone }: SessionEffortStatProps) {
    const [open, setOpen] = useState(false);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const tileRef = useRef<HTMLDivElement>(null);
    const shown = open || prompt;

    // Asked right after saving: bring the tile into view so the popover opens next to it.
    useEffect(() => {
        if (prompt) buttonRef.current?.scrollIntoView({ block: "nearest" });
    }, [prompt]);

    function close() {
        setOpen(false);
        if (prompt) onDone();
    }
    function save(n: number | null) {
        onRate(n);
        close();
    }

    const title = prompt ? t("How hard was that session?") : t("Session effort");

    return (
        <div ref={tileRef} className="ui-stat log-summary-effort">
            <dt>{t("Effort")}</dt>
            <dd>
                <button ref={buttonRef} type="button" className="effort-btn" aria-haspopup="dialog" aria-expanded={shown}
                    onClick={() => (shown ? close() : setOpen(true))}>
                    {value === null
                        ? <span className="effort-rate">{t("Rate")}</span>
                        : <>{value}<EffortMeter value={value} /></>}
                </button>
            </dd>
            <dd className="ui-stat-note">
                {value === null ? t("How hard was it?") : describeSessionRpe(value)}
                {shown && (
                    <Sheet title={title} subtitle={t("The whole session, 0 to 10. You can change it later.")} anchor={tileRef} onClose={close}
                        width={19} panelClassName="effort-sheet"
                        phoneChildren={<EffortSliderBody value={value} prompt={prompt} onSave={save} onClose={close} />}>
                        <SessionRpePicker label={title} value={value} onChange={(n, picked) => (picked ? save(n) : undefined)} />
                        <div className="effort-popover-actions">
                            {prompt
                                ? <button type="button" className="link-btn" onClick={close}>{t("Skip")}</button>
                                : value !== null && <button type="button" className="link-btn" onClick={() => save(null)}>{t("Clear")}</button>}
                        </div>
                    </Sheet>
                )}
            </dd>
        </div>
    );
}

interface SliderProps {
    value: number | null;
    prompt: boolean;
    onSave: (value: number | null) => void;
    onClose: () => void;
}

/** Phones: the sheet's body is a big slider, the anchor names under it, and Save. */
function EffortSliderBody({ value, prompt, onSave, onClose }: SliderProps) {
    const [draft, setDraft] = useState(value ?? 5);
    const sliderId = useId();
    return (
            <div className="effort-sheet-body">
                <output htmlFor={sliderId} className="effort-sheet-value" style={{ "--rpe-i": draft / 10 } as CSSProperties}>
                    <strong>{draft}</strong>
                    <span>{describeSessionRpe(draft)}</span>
                </output>
                <input id={sliderId} type="range" min={0} max={10} step={1} value={draft}
                    className="effort-slider" style={{ "--rpe-pos": draft / 10 } as CSSProperties}
                    aria-label={t("Session effort")} aria-valuetext={`${draft}, ${describeSessionRpe(draft)}`}
                    onChange={e => setDraft(Number(e.target.value))} />
                <div className="effort-slider-ticks" aria-hidden>
                    {SESSION_RPE_TICKS.map(n => (
                        <span key={n} style={{ "--rpe-n": n } as CSSProperties}>{n === 10 ? t("Max") : SESSION_RPE_ANCHORS[n]}</span>
                    ))}
                </div>
                <div className="effort-sheet-actions">
                    {prompt
                        ? <button type="button" className="button-component grey" onClick={onClose}>{t("Skip")}</button>
                        : value !== null && <button type="button" className="button-component grey" onClick={() => onSave(null)}>{t("Clear")}</button>}
                    <button type="button" className="button-component green" onClick={() => onSave(draft)}>{t("Save")}</button>
                </div>
            </div>
    );
}

export default SessionEffortStat;
