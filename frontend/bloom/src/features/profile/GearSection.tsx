import { useEffect, useMemo, useRef, useState } from "react";
import { renameGear, setGearIcon, updateGear } from "../auth/api.ts";
import { forgetLogs, getLogs } from "../logbook/api.ts";
import { forgetTemplates } from "../templates/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import { relativeDate } from "../../utils/workoutUtils.ts";
import { computeGearUsage } from "./gearStats.ts";
import { SHOE_LIFE_KM, gearKind, resolveKind, type GearKind } from "./gearKinds.ts";
import GearIcon from "./GearIcon.tsx";
import GearIconPicker from "./GearIconPicker.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import Chip from "../../components/ui/Chip.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import Input from "../../components/ui/Input.tsx";
import { Check, Pencil, Plus, Trash2, X } from "../../components/icons/index.tsx";
import {t, tn} from "../../i18n/index.ts";

const SUGGESTIONS = [t("Running shoes"), t("Road bike"), t("Trail shoes"), t("Lifting belt"), t("Wrist wraps"), t("Heart-rate strap")];


function lastUsedLabel(iso: string): string {
    const r = relativeDate(iso);
    return r === "Today" || r === "Yesterday" ? r.toLowerCase() : r;
}

const cleanName = (raw: string) => raw.trim().replace(/\s+/g, " ");
const errorText = (e: unknown, fallback: string) => (e as { error?: string })?.error ?? fallback;

interface GearSectionProps {
    initialGear: string[];
    /** Icons picked per item; the rest are guessed from the name. */
    initialIcons?: Record<string, string>;
}

/**
 * Gear closet: add, rename and remove items (saved straight away) and see how
 * much each has been used, with a wear bar for running shoes.
 *
 * Logs refer to gear by name, so a rename goes through the server, which
 * renames it on every log and template too; removing only takes it off the
 * list, and logs that used it keep the name.
 */
function GearSection({ initialGear, initialIcons = {} }: GearSectionProps) {
    const [gear, setGear] = useState<string[]>(initialGear);
    const [icons, setIcons] = useState<Record<string, string>>(initialIcons);
    const [input, setInput] = useState("");
    const [logs, setLogs] = useState<LoggedWorkout[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [editing, setEditing] = useState<{ from: string; value: string } | null>(null);
    const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const editRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        getLogs().then(setLogs).catch(() => null);
    }, []);

    useEffect(() => {
        if (window.location.hash !== "#gear") return;
        document.getElementById("gear")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, []);

    useEffect(() => { if (editing) editRef.current?.select(); }, [editing?.from]); // eslint-disable-line react-hooks/exhaustive-deps

    const usage = useMemo(() => computeGearUsage(logs), [logs]);

    async function persist(next: string[]) {
        const previous = gear;
        setGear(next);
        setSaving(true);
        setError(null);
        try {
            await updateGear(next);
        } catch {
            setGear(previous);
            setError(t("Couldn't save your gear. Try again."));
        } finally {
            setSaving(false);
        }
    }

    function add(raw: string) {
        const name = cleanName(raw);
        if (!name) return;
        if (gear.some(g => g.toLowerCase() === name.toLowerCase())) {
            setError(t("“{name}” is already in your gear.", { name }));
            return;
        }
        setInput("");
        setNotice(null);
        persist([...gear, name]);
    }

    async function saveRename() {
        if (!editing) return;
        const to = cleanName(editing.value);
        if (!to || to === editing.from) { setEditing(null); return; }
        if (gear.some(g => g !== editing.from && g.toLowerCase() === to.toLowerCase())) {
            setError(t("“{to}” is already in your gear.", { to }));
            return;
        }
        setSaving(true);
        setError(null);
        try {
            const result = await renameGear(editing.from, to);
            setGear(prev => prev.map(g => (g === editing.from ? to : g)));
            setIcons(prev => {
                if (!(editing.from in prev)) return prev;
                const { [editing.from]: kept, ...rest } = prev;
                return { ...rest, [to]: kept };
            });
            // Logs and templates now carry the new name: reload them.
            forgetLogs();
            forgetTemplates();
            getLogs().then(setLogs).catch(() => null);
            const touched = [
                result.workouts && tn(result.workouts, "{count} workout", "{count} workouts"),
                result.templates && tn(result.templates, "{count} template", "{count} templates"),
            ].filter(Boolean).join(` ${t("and")} `);
            setNotice(touched ? t("Renamed to “{to}”, in {touched} too.", { to, touched }) : t("Renamed to “{to}”.", { to }));
            setEditing(null);
        } catch (e) {
            setError(errorText(e, t("Couldn't rename it. Try again.")));
        } finally {
            setSaving(false);
        }
    }

    async function pickIcon(name: string, kind: GearKind | null) {
        const previous = icons;
        const next = { ...icons };
        if (kind) next[name] = kind; else delete next[name];
        setIcons(next);
        setError(null);
        try {
            await setGearIcon(name, kind);
        } catch (e) {
            setIcons(previous);
            setError(errorText(e, t("Couldn't change the icon. Try again.")));
        }
    }

    function remove(name: string) {
        setConfirmRemove(null);
        setNotice(null);
        persist(gear.filter(x => x !== name));
        // The server drops the icon along with the item.
        setIcons(prev => { const next = { ...prev }; delete next[name]; return next; });
    }

    const unusedSuggestions = SUGGESTIONS.filter(s => !gear.some(g => g.toLowerCase() === s.toLowerCase()));

    return (
        <Card as="section" className="profile-section" id="gear">
            <CardHeader title={t("Gear")} />

            {error && <div className="error-banner">{error}</div>}
            {notice && <p className="profile-ok" role="status">{notice}</p>}

            {gear.length > 0 ? (
                <ul className="settings-rows gear-list">
                    {gear.map(g => {
                        const u = usage.get(g);
                        const kind = resolveKind(g, icons);
                        const isEditing = editing?.from === g;
                        const wear = kind === "shoe" && u && u.distanceKm > 0 ? Math.min(1, u.distanceKm / SHOE_LIFE_KM) : null;
                        return (
                            <li key={g} className={`ui-setting gear-item gear-${kind}`}>
                                <GearIconPicker name={g} kind={kind} picked={g in icons} guessed={gearKind(g)}
                                    disabled={saving} onPick={k => pickIcon(g, k)} />

                                {isEditing ? (
                                    <form className="gear-item-edit" onSubmit={e => { e.preventDefault(); saveRename(); }}>
                                        <Input size="sm"
                                            ref={editRef}
                                            value={editing.value}
                                            maxLength={100}
                                            aria-label={t("New name for {g}", { g })}
                                            onChange={e => { setEditing({ from: g, value: e.target.value }); setError(null); }}
                                            onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); setEditing(null); } }}
                                        />
                                        <Button type="submit" variant="ghost" size="sm" iconOnly label={t("Save name")} icon={<Check aria-hidden />} disabled={saving} />
                                        <Button variant="ghost" size="sm" iconOnly label={t("Cancel")} icon={<X aria-hidden />} onClick={() => setEditing(null)} />
                                    </form>
                                ) : (
                                    <div className="ui-setting-text">
                                        <span className="ui-setting-label">{g}</span>
                                        <span className="ui-setting-hint">
                                            {u ? (
                                                <>
                                                    {u.distanceKm > 0 && <><b>{u.distanceKm.toFixed(u.distanceKm >= 100 ? 0 : 1)} km</b> · </>}
                                                    {(u.sessions === 1 ? t("{sessions} session", { sessions: u.sessions }) : t("{sessions} sessions", { sessions: u.sessions }))}
                                                    {u.lastUsed && <>{" "}{t("· last used {value}", { value: lastUsedLabel(u.lastUsed) })}</>}
                                                </>
                                            ) : t("Not used yet")}
                                        </span>
                                        {wear !== null && (
                                            <span className={`gear-wear${wear >= 1 ? " worn" : wear >= 0.8 ? " due" : ""}`}
                                                title={t("About {SHOE_LIFE_KM} km is a usual life for running shoes", { SHOE_LIFE_KM })}>
                                                <span className="gear-wear-track"><span style={{ width: `${wear * 100}%` }} /></span>
                                                {wear >= 1 ? t("Past a usual shoe life") : wear >= 0.8 ? t("Nearly due for new ones") : t("{value}% of a usual {SHOE_LIFE_KM} km", { value: Math.round(wear * 100), SHOE_LIFE_KM })}
                                            </span>
                                        )}
                                    </div>
                                )}

                                {!isEditing && (confirmRemove === g ? (
                                    <div className="ui-setting-control">
                                        <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(null)}>{t("Keep")}</Button>
                                        <Button size="sm" variant="danger" disabled={saving} onClick={() => remove(g)}>{t("Remove")}</Button>
                                    </div>
                                ) : (
                                    <div className="ui-setting-control">
                                        <Button variant="ghost" size="sm" iconOnly label={t("Rename {g}", { g })} icon={<Pencil aria-hidden />} disabled={saving}
                                            onClick={() => { setEditing({ from: g, value: g }); setConfirmRemove(null); setNotice(null); }} />
                                        <Button variant="ghost" size="sm" iconOnly label={t("Remove {g}", { g })} icon={<Trash2 aria-hidden />} disabled={saving}
                                            onClick={() => { setConfirmRemove(g); setEditing(null); }} />
                                    </div>
                                ))}
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <EmptyState ghost="rows">{t("No gear yet")}</EmptyState>
            )}

            <form className="gear-add" onSubmit={e => { e.preventDefault(); add(input); }}>
                <Input value={input} maxLength={100} placeholder={t("e.g. Nike Pegasus 41")} aria-label={t("New gear name")}
                    icon={<GearIcon kind={gearKind(input)} size={15} />} onChange={e => { setInput(e.target.value); setError(null); }} />
                <Button type="submit" icon={<Plus aria-hidden />} disabled={!input.trim() || saving}>{t("Add")}</Button>
            </form>

            {unusedSuggestions.length > 0 && gear.length < 3 && (
                <div className="gear-suggestions" role="group" aria-label={t("Quick add")}>
                    {unusedSuggestions.slice(0, 4).map(s => (
                        <Chip key={s} icon={<Plus size={12} aria-hidden />} onClick={() => add(s)}>{s}</Chip>
                    ))}
                </div>
            )}
        </Card>
    );
}

export default GearSection;
