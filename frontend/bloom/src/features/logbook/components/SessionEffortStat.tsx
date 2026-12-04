import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties, RefObject } from "react";
import { createPortal } from "react-dom";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import { useFocusTrap } from "../../../hooks/useFocusTrap.ts";
import { below } from "../../../utils/breakpoints.ts";
import SessionRpePicker from "./SessionRpePicker.tsx";
import { describeSessionRpe, SESSION_RPE_ANCHORS, SESSION_RPE_TICKS, SESSION_RPE_VALUES } from "../sessionRpe.ts";

interface SessionEffortStatProps {
    value: number | null;
    /** Right after saving a session: opens by itself, asks, and offers Skip. */
    prompt: boolean;
    onRate: (value: number | null) => void;
    /** The prompt has been answered or skipped. */
    onDone: () => void;
}

const PHONE = below("md");
const subscribe = (cb: () => void) => {
    const mq = matchMedia(PHONE);
    mq.addEventListener("change", cb);
    return () => mq.removeEventListener("change", cb);
};
const usePhone = () => useSyncExternalStore(subscribe, () => matchMedia(PHONE).matches, () => false);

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
    const phone = usePhone();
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

    const title = prompt ? "How hard was that session?" : "Session effort";

    return (
        <div ref={tileRef} className="log-summary-effort">
            <dt>Effort</dt>
            <dd>
                <button ref={buttonRef} type="button" className="effort-btn" aria-haspopup="dialog" aria-expanded={shown}
                    onClick={() => (shown ? close() : setOpen(true))}>
                    {value === null
                        ? <span className="effort-rate">Rate</span>
                        : <>{value}<EffortMeter value={value} /></>}
                </button>
            </dd>
            <dd className="log-summary-caption">
                {value === null ? "How hard was it?" : describeSessionRpe(value)}
                {shown && (phone
                    ? <EffortSheet title={title} value={value} prompt={prompt} onSave={save} onClose={close} />
                    : <EffortPopover title={title} value={value} prompt={prompt} anchor={tileRef} onSave={save} onClose={close} />)}
            </dd>
        </div>
    );
}

interface PanelProps {
    title: string;
    value: number | null;
    prompt: boolean;
    onSave: (value: number | null) => void;
    onClose: () => void;
}

/** Wide screens: a small card under the tile (never over its caption) with the bar meter; a pick saves and closes. */
function EffortPopover({ title, value, prompt, anchor, onSave, onClose }: PanelProps & { anchor: RefObject<HTMLElement | null> }) {
    const ref = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const [pos, setPos] = useState<{ top: number; left: number; caret: number; above: boolean } | null>(null);
    useFocusTrap(ref, onClose, root => root.querySelector<HTMLElement>("[role=radio][tabindex='0']"));

    // Hangs from the tile: starts at its left edge, or ends at its right edge when the tile is narrower than the
    // card (the summary's last column), so it never pokes out past the summary. A caret points at the rating.
    useLayoutEffect(() => {
        function place() {
            const tile = anchor.current;
            const el = ref.current;
            if (!tile || !el) return;
            const a = tile.getBoundingClientRect();
            const btn = tile.querySelector(".effort-btn")?.getBoundingClientRect() ?? a;
            const margin = 8;
            const gap = 8;
            const width = el.offsetWidth;
            const preferred = a.left + width <= a.right ? a.left : a.right - width;
            const left = Math.min(Math.max(margin, preferred), window.innerWidth - width - margin);
            const fitsBelow = a.bottom + gap + el.offsetHeight <= window.innerHeight - margin;
            const top = fitsBelow ? a.bottom + gap : Math.max(margin, a.top - el.offsetHeight - gap);
            const caret = Math.min(Math.max(16, btn.left + Math.min(btn.width, 40) / 2 - left), width - 16);
            setPos({ top, left, caret, above: !fitsBelow });
        }
        place();
        document.addEventListener("scroll", place, { capture: true, passive: true });
        window.addEventListener("resize", place);
        return () => {
            document.removeEventListener("scroll", place, { capture: true });
            window.removeEventListener("resize", place);
        };
    }, [anchor]);

    // A click anywhere else closes it (the button that opened it included).
    useEffect(() => {
        function onDown(e: PointerEvent) {
            const target = e.target as Node;
            // A click on the tile is left to its button, which toggles it.
            if (!ref.current?.contains(target) && !anchor.current?.contains(target)) onClose();
        }
        document.addEventListener("pointerdown", onDown, true);
        return () => document.removeEventListener("pointerdown", onDown, true);
    }, [onClose, anchor]);

    return createPortal(
        <div ref={ref} className="effort-popover" role="dialog" aria-labelledby={titleId}
            data-side={pos?.above ? "above" : "below"}
            style={pos ? { top: pos.top, left: pos.left, "--caret-x": `${pos.caret}px` } as CSSProperties : { visibility: "hidden" }}>
            <div className="effort-popover-head">
                <h2 id={titleId} className="effort-popover-title">{title}</h2>
                {prompt
                    ? <button type="button" className="link-btn" onClick={onClose}>Skip</button>
                    : value !== null && <button type="button" className="link-btn" onClick={() => onSave(null)}>Clear</button>}
            </div>
            <SessionRpePicker labelledBy={titleId} value={value}
                onChange={(n, picked) => (picked ? onSave(n) : undefined)} />
        </div>,
        document.body,
    );
}

/** Phones: a bottom sheet with a big slider, the anchor names under it, and Save. */
function EffortSheet({ title, value, prompt, onSave, onClose }: PanelProps) {
    const [draft, setDraft] = useState(value ?? 5);
    const sliderId = useId();
    return createPortal(
        <Overlay title={title} subtitle="The whole session, 0 to 10. You can change it later." onClose={onClose} panelClassName="effort-sheet">
            <div className="effort-sheet-body">
                <output htmlFor={sliderId} className="effort-sheet-value" style={{ "--rpe-i": draft / 10 } as CSSProperties}>
                    <strong>{draft}</strong>
                    <span>{describeSessionRpe(draft)}</span>
                </output>
                <input id={sliderId} type="range" min={0} max={10} step={1} value={draft}
                    className="effort-slider" style={{ "--rpe-pos": draft / 10 } as CSSProperties}
                    aria-label="Session effort" aria-valuetext={`${draft}, ${describeSessionRpe(draft)}`}
                    onChange={e => setDraft(Number(e.target.value))} />
                <div className="effort-slider-ticks" aria-hidden>
                    {SESSION_RPE_TICKS.map(n => (
                        <span key={n} style={{ "--rpe-n": n } as CSSProperties}>{n === 10 ? "Max" : SESSION_RPE_ANCHORS[n]}</span>
                    ))}
                </div>
                <div className="effort-sheet-actions">
                    {prompt
                        ? <button type="button" className="button-component grey" onClick={onClose}>Skip</button>
                        : value !== null && <button type="button" className="button-component grey" onClick={() => onSave(null)}>Clear</button>}
                    <button type="button" className="button-component green" onClick={() => onSave(draft)}>Save</button>
                </div>
            </div>
        </Overlay>,
        document.body,
    );
}

export default SessionEffortStat;
