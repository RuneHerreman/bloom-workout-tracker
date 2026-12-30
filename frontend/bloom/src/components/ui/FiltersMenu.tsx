import { useRef, useState } from "react";
import { Check, ChevronDown, ListFilter } from "../icons/index.tsx";
import Sheet from "./Sheet.tsx";
import Tooltip from "./Tooltip.tsx";
import "./ui.css";
import {t} from "../../i18n/index.ts";

/** One section of a `FiltersMenu`: several values can be on at once. */
export interface FilterGroup {
    label: string;
    options: readonly { value: string; label: string; count?: number }[];
    selected: readonly string[];
    onChange: (selected: string[]) => void;
    /** What is on before anyone filters (default: nothing). Only a difference counts as a filter, and "Clear all" goes back to it. */
    base?: readonly string[];
}

const NONE: readonly string[] = [];
const changes = ({ selected, base = NONE }: FilterGroup) => selected.filter(v => !base.includes(v)).length + base.filter(v => !selected.includes(v)).length;

/** Every filter of a list behind one button: a section each in one popup. The button says how many are on. `iconOnly` where it's narrow. */
function FiltersMenu({ groups, iconOnly }: { groups: readonly FilterGroup[]; iconOnly?: boolean }) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLButtonElement>(null);
    const active = groups.reduce((n, g) => n + changes(g), 0);
    const picked = groups.filter(changes).flatMap(g => g.options.filter(o => g.selected.includes(o.value)).map(o => o.label));
    const trigger = { ref, type: "button" as const, "aria-haspopup": "dialog" as const, "aria-expanded": open, onClick: () => setOpen(o => !o) };
    return (
        <>
            {iconOnly ? (
                <Tooltip text={picked.length ? `${t("Filter")}: ${picked.join(", ")}` : t("Filter")}>
                    <button {...trigger} className={`ui-btn secondary icon-only ui-filter${active ? " active" : ""}`} aria-label={active ? `${t("Filter")} · ${active}` : t("Filter")}>
                        <ListFilter aria-hidden />
                        {active > 0 && <span className="ui-filter-count">{active}</span>}
                    </button>
                </Tooltip>
            ) : (
                <button {...trigger} className={`ui-btn secondary ui-filter${active ? " active" : ""}`}>
                    <ListFilter aria-hidden />
                    <span className="ui-btn-label">{t("Filter")}{active > 0 && <span className="ui-filter-value"> · {active}</span>}</span>
                    <ChevronDown aria-hidden />
                </button>
            )}
            {open && (
                <Sheet title={t("Filter")} anchor={ref} onClose={() => setOpen(false)} width={17} menu>
                    {groups.map(g => (
                        <div key={g.label} className="ui-facets-group" role="group" aria-label={g.label}>
                            <span className="ui-facets-title">{g.label}</span>
                            <ul className="ui-menu-list">
                                {g.options.map(o => {
                                    const on = g.selected.includes(o.value);
                                    return (
                                        <li key={o.value}>
                                            <button type="button" className="ui-menu-item" role="checkbox" aria-checked={on}
                                                onClick={() => g.onChange(on ? g.selected.filter(v => v !== o.value) : [...g.selected, o.value])}>
                                                <span className={`ui-menu-check${on ? " on" : ""}`} aria-hidden>{on && <Check size={12} />}</span>
                                                <span className="ui-menu-label">{o.label}</span>
                                                {o.count != null && <span className="ui-menu-count">{o.count}</span>}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    ))}
                    {active > 0 && (
                        <button type="button" className="ui-menu-clear" onClick={() => groups.filter(changes).forEach(g => g.onChange([...(g.base ?? NONE)]))}>
                            <span className="ui-label">{t("Clear all")}</span>
                        </button>
                    )}
                </Sheet>
            )}
        </>
    );
}

export default FiltersMenu;
