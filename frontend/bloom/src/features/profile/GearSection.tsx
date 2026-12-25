import { useEffect, useMemo, useState } from "react";
import { renameGear, setGearIcon, setGearLimit, updateGear } from "../auth/api.ts";
import { forgetLogs, getLogs, peekLogs, type LoggedWorkout } from "../logbook/api.ts";
import { forgetTemplates } from "../templates/api.ts";
import { relativeDate } from "../../utils/workoutUtils.ts";
import { computeGearUsage, type GearUsage } from "./gearStats.ts";
import { resolveKind, resolveLimit, type GearKind } from "./gearKinds.ts";
import GearIcon from "./GearIcon.tsx";
import GearDialog, { type GearDetails } from "./GearDialog.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { Plus } from "../../components/icons/index.tsx";
import {t, tn} from "../../i18n/index.ts";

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

/** The entry moves along with a renamed item. */
function renamed<T>(map: Record<string, T>, from: string, to: string): Record<string, T> {
    return from in map ? withEntry(withEntry(map, from, null), to, map[from]) : map;
}

/**
 * Gear closet: what you have and how much each was used; a row opens it to change or remove.
 *
 * Logs refer to gear by name, so a rename goes through the server, which
 * renames it on every log and template too; removing only takes it off the
 * list, and logs that used it keep the name.
 */
function GearSection({ initialGear, initialIcons = {}, initialLimits = {} }: GearSectionProps) {
    const [gear, setGear] = useState<string[]>(initialGear);
    const [icons, setIcons] = useState<Record<string, string>>(initialIcons);
    const [limits, setLimits] = useState<Record<string, number>>(initialLimits);
    const [logs, setLogs] = useState<LoggedWorkout[] | null>(() => peekLogs() ?? null);
    const [open, setOpen] = useState<{ name: string } | "new" | null>(null);
    const { showToast } = useToast();

    useEffect(() => { getLogs().then(setLogs).catch(() => null); }, []);

    useEffect(() => {
        if (window.location.hash !== "#gear") return;
        document.getElementById("gear")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, []);

    const usage = useMemo(() => (logs ? computeGearUsage(logs) : null), [logs]);
    const editing = open && open !== "new" ? open.name : null;
    const detailsOf = (name: string): GearDetails => ({ name, icon: (icons[name] ?? null) as GearKind | null, limit: limits[name] ?? null });

    /** Stores the icon and the limit of an item that is on the list, as far as they differ from `had`. */
    async function saveDetails({ name, icon, limit }: GearDetails, had: Omit<GearDetails, "name"> = { icon: null, limit: null }) {
        if (icon !== had.icon) {
            await setGearIcon(name, icon);
            setIcons(prev => withEntry(prev, name, icon));
        }
        if (limit !== had.limit) {
            await setGearLimit(name, limit);
            setLimits(prev => withEntry(prev, name, limit));
        }
    }

    async function add(details: GearDetails) {
        await updateGear([...gear, details.name]);
        setGear([...gear, details.name]);
        // The item is there by now: what failed after that is one tap away in its row.
        await saveDetails(details).catch(() => showToast({ message: t("Couldn't save your gear. Try again.") }));
    }

    async function change(from: string, details: GearDetails) {
        const had = detailsOf(from), to = details.name;
        if (to !== from) {
            const result = await renameGear(from, to);
            setGear(prev => prev.map(g => (g === from ? to : g)));
            setIcons(prev => renamed(prev, from, to));
            setLimits(prev => renamed(prev, from, to));
            setOpen({ name: to });
            // Logs and templates now carry the new name: reload them.
            forgetLogs();
            forgetTemplates();
            getLogs().then(setLogs).catch(() => null);
            const touched = [
                result.workouts && tn(result.workouts, "{count} workout", "{count} workouts"),
                result.templates && tn(result.templates, "{count} template", "{count} templates"),
            ].filter(Boolean).join(` ${t("and")} `);
            if (touched) showToast({ message: t("Renamed to “{to}”, in {touched} too.", { to, touched }) });
        }
        await saveDetails(details, had);
    }

    /** Gone at once, with a way back: the server drops the icon and limit along with the item, so undo sets them again. */
    async function remove(name: string) {
        const before = gear, had = detailsOf(name);
        setOpen(null);
        setGear(gear.filter(g => g !== name));
        try {
            await updateGear(gear.filter(g => g !== name));
        } catch {
            setGear(before);
            showToast({ message: t("Couldn't save your gear. Try again.") });
            return;
        }
        showToast({
            message: t("Removed “{name}”.", { name }), actionLabel: t("Undo"),
            onAction: async () => {
                try {
                    await updateGear(before);
                    setGear(before);
                    await saveDetails(had);
                } catch {
                    showToast({ message: t("Couldn't save your gear. Try again.") });
                }
            },
        });
    }

    return (
        <Card as="section" className="profile-section" id="gear">
            <CardHeader title={t("Gear")}
                action={<Button variant="soft" size="sm" iconOnly label={t("Add gear")} icon={<Plus aria-hidden />} onClick={() => setOpen("new")} />} />

            {gear.length === 0 ? <EmptyState ghost="rows">{t("No gear yet")}</EmptyState> : (
                <ListCard flat label={t("Gear")}>
                    {gear.map(g => {
                        const kind = resolveKind(g, icons), used = usage?.get(g);
                        return (
                            <ListCardItem key={g} leading={<span className="ui-kind plain" aria-hidden><GearIcon kind={kind} size={18} /></span>}
                                trailing={usage && <Used usage={used} limit={resolveLimit(g, kind, limits)} />}
                                onClick={() => setOpen({ name: g })}>
                                <span className="ui-row-title">{g}</span>
                                {usage && <span className="ui-row-sub">{used?.lastUsed ? relativeDate(used.lastUsed) : t("Not used yet")}</span>}
                            </ListCardItem>
                        );
                    })}
                </ListCard>
            )}

            {open && (editing != null
                ? <GearDialog item={{ ...detailsOf(editing), km: usage?.get(editing)?.distanceKm ?? 0 }} taken={gear} onSave={d => change(editing, d)} onRemove={() => void remove(editing)} onClose={() => setOpen(null)} />
                : <GearDialog taken={gear} onSave={add} onClose={() => setOpen(null)} />)}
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
