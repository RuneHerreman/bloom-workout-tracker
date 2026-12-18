import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Tooltip from "../../components/ui/Tooltip.tsx";
import type { ActivityMetaById } from "./routeFilters.ts";
import { formatKm, formatPace, type ExplorerRoute } from "./routeGeometry.ts";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

const PAGE = 60;

const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

interface Props {
    routes: readonly ExplorerRoute[];
    meta: ActivityMetaById;
    selectedId: string | null;
    onSelect: (id: string | null) => void;
    label: string;
}

/** Activities as a list of buttons: choosing one highlights it on the map; its own link opens it. */
export default function RouteActivityList({ routes, meta, selectedId, onSelect, label }: Props) {
    const [shown, setShown] = useState(PAGE);
    const visible = routes.slice(0, shown);
    return (
        <>
            <ul className="rx-list" aria-label={label}>
                {visible.map(r => {
                    const m = meta.get(r.workoutId);
                    const pace = formatPace(m?.minutes ?? null, r.distanceKm);
                    const selected = r.id === selectedId;
                    return (
                        <li key={r.id} className={`rx-item${selected ? " selected" : ""}`}>
                            <button
                                type="button"
                                className="rx-item-main"
                                aria-pressed={selected}
                                onClick={() => onSelect(selected ? null : r.id)}
                            >
                                <span className="rx-item-title">{m?.name || r.sport}</span>
                                <span className="rx-item-meta">
                                    {fmtDate(r.startedAt)} · {formatKm(r.distanceKm)}{pace ? ` · ${pace}` : ""}
                                </span>
                            </button>
                            <Tooltip text={t("Open activity")}>
                                <Link
                                    className="rx-item-open"
                                    to={`/activities/${r.workoutId}?exercise=${r.exercise}`}
                                    aria-label={t("Open activity {value}, {value2}", { value: m?.name || r.sport, value2: fmtDate(r.startedAt) })}
                                >
                                    <ArrowUpRight size={16} aria-hidden />
                                </Link>
                            </Tooltip>
                        </li>
                    );
                })}
            </ul>
            {routes.length > shown && (
                <div className="rx-filter-actions">
                    <Button size="sm" variant="ghost" onClick={() => setShown(s => s + PAGE)}>
                        {t("Show more ({value} left)", { value: routes.length - shown })}
                    </Button>
                </div>
            )}
        </>
    );
}
