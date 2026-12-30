import { Fragment, useRef, useState } from "react";
import { Check, ChevronDown, Plus, X } from "../../../components/icons/index.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import { t } from "../../../i18n/index.ts";
import { SECTIONS } from "../metrics.ts";
import type { OverlayChoice, OverlayState } from "./useOverlay.ts";
import "./overlay.css";

/**
 * The last item of a graph's legend: adds a second metric behind it, and then names that grey line. The name picks
 * another, the cross takes it away. With one thing to add, the button is that thing.
 */
function OverlayPicker({ state }: { state: OverlayState }) {
    const { suggested, others, picked, pick } = state;
    const [open, setOpen] = useState(false);
    const [all, setAll] = useState(false);
    const ref = useRef<HTMLButtonElement>(null);
    const only = suggested.length + others.length === 1 ? suggested[0] ?? others[0] : null;
    if (!suggested.length && !others.length) return null;
    // Nothing to suggest, or the picked one is further down: straight to the whole list.
    const showAll = all || !suggested.length || others.some(o => o.key === picked?.key);
    const press = () => { if (only) pick(picked ? null : only.key); else { setAll(false); setOpen(o => !o); } };
    const option = (o: OverlayChoice) => {
        const on = o.key === picked?.key;
        return (
            <li key={o.key} role="presentation">
                <button type="button" className="ui-menu-item" role="option" aria-selected={on} onClick={() => { pick(on ? null : o.key); setOpen(false); }}>
                    <span className={`ui-menu-check radio${on ? " on" : ""}`} aria-hidden>{on && <Check size={12} />}</span>
                    <span className="ui-menu-label">{o.title}</span>
                </button>
            </li>
        );
    };
    return (
        <>
            <span className={`overlay-pick${picked ? " on" : ""}`}>
                <button ref={ref} type="button" className="overlay-pick-name" onClick={press}
                    aria-haspopup={only ? undefined : "dialog"} aria-expanded={only ? undefined : open} aria-pressed={only ? !!picked : undefined}>
                    {picked ? <span aria-hidden className="overlay-swatch" /> : <Plus size={14} aria-hidden />}
                    <span className="ui-label">{picked?.title ?? only?.title ?? t("Compare with")}</span>
                    {picked && !only && <ChevronDown size={14} aria-hidden />}
                </button>
                {picked && (
                    <button type="button" className="overlay-pick-off" aria-label={t("Remove {name}", { name: picked.title })} onClick={() => pick(null)}>
                        <X size={14} aria-hidden />
                    </button>
                )}
            </span>
            {open && (
                <Sheet title={t("Compare with")} anchor={ref} onClose={() => setOpen(false)} width={15} menu>
                    <div role="listbox" aria-label={t("Compare with")}>
                        {suggested.length > 0 && <ul className="ui-menu-list" role="group" aria-label={t("Suggested")}>{suggested.map(option)}</ul>}
                        {showAll && SECTIONS.map(s => ({ ...s, items: others.filter(o => o.section === s.key) })).filter(s => s.items.length > 0).map(s => (
                            <Fragment key={s.key}>
                                <p className="overlay-section" aria-hidden>{s.title}</p>
                                <ul className="ui-menu-list" role="group" aria-label={s.title}>{s.items.map(option)}</ul>
                            </Fragment>
                        ))}
                    </div>
                    {!showAll && others.length > 0 && (
                        <button type="button" className="ui-menu-clear" onClick={() => setAll(true)}><span className="ui-label">{t("More")}</span></button>
                    )}
                </Sheet>
            )}
        </>
    );
}

export default OverlayPicker;
