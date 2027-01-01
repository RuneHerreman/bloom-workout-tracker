import { useEffect, useMemo, useState } from "react";
import { updateGear } from "../auth/api.ts";
import { getLogs, peekLogs, type LoggedWorkout } from "../logbook/api.ts";
import { relativeDate } from "../../utils/workoutUtils.ts";
import { computeGearUsage, type GearUsage } from "./gearStats.ts";
import { resolveKind, resolveLimit } from "./gearKinds.ts";
import GearIcon from "./GearIcon.tsx";
import GearDialog, { type GearDetails } from "./GearDialog.tsx";
import { saveGearDetails } from "./gearActions.ts";
import { metricPath } from "../insights/metrics.ts";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { Plus } from "../../components/icons/index.tsx";
import {t} from "../../i18n/index.ts";

interface GearSectionProps {
    initialGear: string[];
    /** Icons picked per item; the rest are guessed from the name. */
    initialIcons?: Record<string, string>;
    /** Distance limits set per item, in km; the rest have the usual one of their kind. */
    initialLimits?: Record<string, number>;
}

/** A copy with `name` set, or without it for null. */
function withEntry<T>(map: Record<string, T>, name: string, value: T | null): Record<string, T> {
    const next = { ...map };
    if (value === null) delete next[name]; else next[name] = value;
    return next;
}

/** Gear closet: what you have and how much each was used. A row opens the item's own page, where it can be changed or removed too. */
function GearSection({ initialGear, initialIcons = {}, initialLimits = {} }: GearSectionProps) {
    const [gear, setGear] = useState<string[]>(initialGear);
    const [icons, setIcons] = useState<Record<string, string>>(initialIcons);
    const [limits, setLimits] = useState<Record<string, number>>(initialLimits);
    const [logs, setLogs] = useState<LoggedWorkout[] | null>(() => peekLogs() ?? null);
    const [adding, setAdding] = useState(false);
    const { showToast } = useToast();

    useEffect(() => { getLogs().then(setLogs).catch(() => null); }, []);

    useEffect(() => {
        if (window.location.hash !== "#gear") return;
        document.getElementById("gear")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, []);

    const usage = useMemo(() => (logs ? computeGearUsage(logs) : null), [logs]);
    async function add(details: GearDetails) {
        await updateGear([...gear, details.name]);
        setGear([...gear, details.name]);
        // The item is there by now: what failed after that is a tap away on its page.
        try {
            await saveGearDetails(details);
            setIcons(prev => withEntry(prev, details.name, details.icon));
            setLimits(prev => withEntry(prev, details.name, details.limit));
        } catch { showToast({ message: t("Couldn't save your gear. Try again.") }); }
    }

    return (
        <Card as="section" className="profile-section" id="gear">
            <CardHeader title={t("Gear")}
                action={<Button variant="soft" size="sm" iconOnly label={t("Add gear")} icon={<Plus aria-hidden />} onClick={() => setAdding(true)} />} />

            {gear.length === 0 ? <EmptyState ghost="rows">{t("No gear yet")}</EmptyState> : (
                <ListCard flat label={t("Gear")}>
                    {gear.map(g => {
                        const kind = resolveKind(g, icons), used = usage?.get(g);
                        return (
                            <ListCardItem key={g} leading={<span className="ui-kind plain" aria-hidden><GearIcon kind={kind} size={18} /></span>}
                                trailing={usage && <Used usage={used} limit={resolveLimit(g, kind, limits)} />}
                                to={metricPath("gear", g)}>
                                <span className="ui-row-title">{g}</span>
                                {usage && <span className="ui-row-sub">{used?.lastUsed ? relativeDate(used.lastUsed) : t("Not used yet")}</span>}
                            </ListCardItem>
                        );
                    })}
                </ListCard>
            )}

            {adding && <GearDialog taken={gear} onSave={add} onClose={() => setAdding(false)} />}
        </Card>
    );
}

/** How much an item did: its kilometres (against its limit, with a bar), else its sessions. */
function Used({ usage, limit }: { usage?: GearUsage; limit: number }) {
    const km = usage?.distanceKm ?? 0;
    if (!km && !limit) return usage && <span className="ui-row-value"><b>{usage.sessions}</b> {usage.sessions === 1 ? t("session") : t("sessions")}</span>;
    const value = <span className="ui-row-value"><b>{km.toFixed(km >= 100 || !km ? 0 : 1)}</b>{limit > 0 && ` / ${limit}`} km</span>;
    if (!limit) return value;
    const share = Math.min(1, km / limit);
    return (
        <span className="gear-wear">
            {value}
            <span className={`gear-wear-bar${share >= 0.8 ? " due" : ""}`} aria-hidden><span style={{ width: `${share * 100}%` }} /></span>
        </span>
    );
}

export default GearSection;
