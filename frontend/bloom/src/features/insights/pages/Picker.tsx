import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search } from "../../../components/icons/index.tsx";
import Sheet from "../../../components/ui/Sheet.tsx";
import Sparkline from "../../../components/viz/Sparkline.tsx";
import "../../../components/viz/viz.css";
import {t} from "../../../i18n/index.ts";

export interface PickerItem {
    id: string;
    name: string;
    meta?: string;
    spark?: number[];
    change?: { text: string; tone: "good" | "bad" | "neutral" } | null;
}

/**
 * The item row above a lift, muscle or activity chart: a search button first, opening the whole list (a sheet on a
 * phone, with a search field when it's long), then the first few as chips. Picking keeps the range and averaging.
 */
function Picker({ items, selected, base, allLabel, chips = 4, leading }: {
    items: PickerItem[];
    selected: string | null;
    /** The metric's path; the item's id is added to it. */
    base: string;
    allLabel: string;
    chips?: number;
    /** A chip before the items ("All cardio"). */
    leading?: ReactNode;
}) {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState("");
    const searchRef = useRef<HTMLButtonElement>(null);
    const row = useRef<HTMLDivElement>(null);
    // The picked one is always in view, also when it sits past the edge of a phone.
    useLayoutEffect(() => {
        const on = row.current?.querySelector<HTMLElement>(".active");
        if (row.current && on) row.current.scrollLeft = on.offsetLeft + on.offsetWidth / 2 - row.current.clientWidth / 2;
    }, [selected, items.length]);
    const go = (id: string) => navigate({ pathname: `${base}/${encodeURIComponent(id)}`, search: params.toString() }, { replace: true });
    const shown = items.slice(0, chips);
    if (selected && !shown.some(i => i.id === selected)) {
        const pick = items.find(i => i.id === selected);
        if (pick) shown.push(pick);
    }
    const filtered = q ? items.filter(i => i.name.toLowerCase().includes(q.toLowerCase())) : items;
    return (
        <>
            <div className="metric-picker" ref={row}>
                {items.length > 1 && (
                    <button ref={searchRef} type="button" className="metric-chip metric-chip-search" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={allLabel} title={allLabel}>
                        <Search size={16} aria-hidden />
                    </button>
                )}
                {leading}
                {shown.map(i => (
                    <button key={i.id} type="button" className={`metric-chip${i.id === selected ? " active" : ""}`}
                        aria-current={i.id === selected ? "true" : undefined} onClick={() => go(i.id)}><span className="ui-label">{i.name}</span></button>
                ))}
            </div>
            {open && (
                <Sheet title={allLabel} anchor={searchRef} width={24} onClose={() => setOpen(false)}>
                    {items.length > 6 && (
                        <input className="metric-search" autoFocus type="search" placeholder={t("Search")} aria-label={t("Search")} value={q} onChange={e => setQ(e.target.value)} />
                    )}
                    <ul className="metric-list">
                        {filtered.map(i => (
                            <li key={i.id}>
                                <button type="button" className={`metric-list-item${i.id === selected ? " active" : ""}`}
                                    onClick={() => { setOpen(false); go(i.id); }}>
                                    <span className="metric-list-name"><span>{i.name}</span>{i.meta && <span className="metric-list-meta">{i.meta}</span>}</span>
                                    <span className="metric-list-spark">{i.spark && i.spark.length > 1 ? <Sparkline values={i.spark} color="var(--chart-1)" /> : null}</span>
                                    <span className={`metric-list-change tone-${i.change?.tone ?? "neutral"}`}>{i.change?.text ?? ""}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </Sheet>
            )}
        </>
    );
}

export default Picker;
