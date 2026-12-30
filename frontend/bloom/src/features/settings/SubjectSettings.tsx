import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { clearLeaderboardCache } from "../leaderboard/api.ts";
import type { InsightTopic, PromptFrequency } from "./types.ts";
import { forgetSeries } from "../insights/api.ts";
import { FREQUENCIES, SETTINGS, hourLabel, patchFor, readSetting, missingFor } from "./registry.ts";
import type { SettingDef } from "./registry.ts";
import { sectionsOf, settingPath, type Subject } from "./subjects.ts";
import { FOOD_REGIONS, HOME_COUNTRY, MAX_FOOD_COUNTRIES, regionName } from "./foodRegions.ts";
import GeneralSettings from "./GeneralSettings.tsx";
import TestEmailRow from "./TestEmailRow.tsx";
import Card from "../../components/ui/Card.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import Select from "../../components/ui/Select.tsx";
import FilterMenu from "../../components/ui/FilterMenu.tsx";
import { locale, t } from "../../i18n/index.ts";

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** Saves one setting, with the side effects some of them need, and keeps the error for the row. */
function useSave(def: SettingDef) {
    const { update } = usePreferences();
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<ReactNode>(null);
    async function save(next: unknown, which = def) {
        setSaving(true);
        setError(null);
        try {
            await update(patchFor(which, next));
            forgetSeries();
            if (which.key === "showOnLeaderboard" || which.key === "leaderboard") clearLeaderboardCache();
        } catch (e) {
            // The leaderboard shows usernames, and sign-up doesn't ask for one.
            setError(which.key === "showOnLeaderboard" && (e as { status?: number })?.status === 400
                ? <Link to="/profile/account">{t("Pick a username first.")}</Link>
                : t("Couldn't save \"{name}\". Try again.", { name: t(which.label) }));
        } finally {
            setSaving(false);
        }
    }
    return { save, saving, error };
}

function Setting({ def }: { def: SettingDef }) {
    const { preferences, loaded } = usePreferences();
    const { save, saving, error } = useSave(def);
    const value = readSetting(preferences, def);
    const off = !loaded || saving;
    const missing = missingFor(def, preferences);
    const hint = missing.length > 0 ? <Link to={settingPath(missing[0].key)}>{t("Needs {name}.", { name: missing.map(s => t(s.label)).join(", ") })}</Link>
        : def.group === "modules" && value === false ? t("Your data is kept.") : def.hint && t(def.hint);

    if (def.kind === "switch") {
        return <><SettingRow label={t(def.label)} hint={hint} checked={value === true} onChange={v => save(v)} disabled={off} />{error && <p className="ui-field-hint error" role="alert">{error}</p>}</>;
    }
    return (
        <>
            <SettingRow label={t(def.label)} hint={hint} control={id => def.kind === "choice" ? (
                <Select size="sm" aria-labelledby={id} value={String(value)} disabled={off} onChange={v => save(typeof def.options?.[0]?.value === "string" ? v : Number(v))}
                    options={def.options?.map(o => ({ value: String(o.value), label: t(o.label) })) ?? []} />
            ) : (
                <Select size="sm" aria-labelledby={id} value={value as PromptFrequency} disabled={off} onChange={v => save(v)}
                    options={FREQUENCIES.map(f => ({ value: f.value, label: t(f.label) }))} />
            )} />
            {error && <p className="ui-field-hint error" role="alert">{error}</p>}
        </>
    );
}

/** The food timeline's two hours in one row: "06:00 – 23:00". Each end limits the other. */
function TimelineSetting({ from, to }: { from: SettingDef; to: SettingDef }) {
    const { preferences, loaded } = usePreferences();
    const { save, saving, error } = useSave(from);
    const start = Number(readSetting(preferences, from));
    const end = Number(readSetting(preferences, to));
    const off = !loaded || saving;
    return (
        <>
            <SettingRow label={t("Food timeline")} control={
                <span className="settings-range">
                    <Select size="sm" aria-label={t("Food timeline starts at")} value={String(start)} disabled={off} onChange={v => save(Number(v), from)}
                        options={HOURS.map(h => ({ value: String(h), label: hourLabel(h), disabled: h >= end }))} />
                    <span aria-hidden>–</span>
                    <Select size="sm" aria-label={t("Food timeline ends at")} value={String(end)} disabled={off} onChange={v => save(Number(v), to)}
                        options={HOURS.map(h => ({ value: String(h), label: hourLabel(h), disabled: h <= start }))} />
                </span>
            } />
            {error && <p className="ui-field-hint error" role="alert">{error}</p>}
        </>
    );
}

const INSIGHT_TOPICS: { topic: InsightTopic; label: string; health?: boolean; nutrition?: boolean; cardio?: boolean }[] = [
    { topic: "Sleep", label: t("Sleep"), health: true },
    { topic: "Hrv", label: t("HRV and resting heart rate"), health: true },
    { topic: "CheckIn", label: t("Readiness check-in") },
    { topic: "Weather", label: t("Weather"), cardio: true },
    { topic: "Load", label: t("Training load") },
    { topic: "Nutrition", label: t("Nutrition"), nutrition: true },
    { topic: "Readiness", label: t("Low readiness days") },
    { topic: "Movement", label: t("Steps and movement"), health: true },
];

/** Several of a list: the row says what is ticked ("5 of 7"), a tap opens the list. */
function ListSetting<T extends string>({ label, hint, options, value, summary, max, error: message, onSave }: {
    label: string; hint?: string; options: { value: T; label: string }[]; value: T[]; summary: (picked: T[]) => string;
    max?: number; error: string; onSave: (picked: T[]) => Promise<void>;
}) {
    const { loaded } = usePreferences();
    const [error, setError] = useState<string | null>(null);
    // What was ticked while a save is still on its way: an older answer never undoes a newer tick.
    const [draft, setDraft] = useState<T[] | null>(null);
    const saves = useRef(0);
    const picked = draft ?? value;

    async function save(next: T[]) {
        const mine = ++saves.current;
        setDraft(next);
        setError(null);
        try {
            await onSave(next);
        } catch {
            setError(message);
        } finally {
            if (mine === saves.current) setDraft(null);
        }
    }

    return (
        <>
            <SettingRow label={label} hint={hint} control={id => (
                <FilterMenu setting label={label} options={options} selected={picked} onChange={save} max={max}
                    trigger={{ className: "ui-select sm ui-select-drawn", labelledBy: id, disabled: !loaded,
                        content: <span className="ui-select-value">{summary(picked)}</span> }} />
            )} />
            {error && <p className="ui-field-hint error" role="alert">{error}</p>}
        </>
    );
}

/** What insights may be about. */
function InsightTopics() {
    const { preferences: { modules, feedback }, update } = usePreferences();
    if (!feedback.insights) return null;
    const topics = INSIGHT_TOPICS.filter(x => (!x.health || modules.healthData) && (!x.nutrition || modules.nutrition) && (!x.cardio || modules.cardio));
    const shown = topics.map(x => x.topic);
    return (
        <ListSetting label={t("Topics")} options={topics.map(x => ({ value: x.topic, label: t(x.label) }))}
            value={shown.filter(x => !feedback.mutedInsightTopics.includes(x))} error={t("Couldn't save the insight topics. Try again.")}
            summary={on => on.length === shown.length ? t("All") : on.length === 0 ? t("None") : t("{count} of {total}", { count: on.length, total: shown.length })}
            onSave={async on => {
                // A topic of a feature that is off keeps its choice.
                await update({ feedback: { mutedInsightTopics: [...feedback.mutedInsightTopics.filter(m => !shown.includes(m)), ...shown.filter(x => !on.includes(x))] } });
                forgetSeries();
            }} />
    );
}

/** The countries whose products come first in the food search. None ticked is the server's default, so that one shows as ticked. */
function FoodCountries({ def }: { def: SettingDef }) {
    const { preferences, update } = usePreferences();
    const options = useMemo(() => FOOD_REGIONS.map(r => ({ value: r.tag as string, label: regionName(r.code) })).sort((a, b) => a.label.localeCompare(b.label, locale())), []);
    const picked = preferences.loggingAids.foodCountries;
    const names = (tags: string[]) => options.filter(o => tags.includes(o.value)).map(o => o.label);
    return (
        <ListSetting label={t(def.label)} hint={def.hint && t(def.hint)} options={options} value={picked.length > 0 ? picked : [HOME_COUNTRY]} max={MAX_FOOD_COUNTRIES}
            error={t("Couldn't save \"{name}\". Try again.", { name: t(def.label) })}
            summary={tags => names(tags).slice(0, 1).concat(tags.length > 1 ? `+${tags.length - 1}` : []).join(" ")}
            onSave={tags => update(patchFor(def, tags))} />
    );
}

/** One subject's page: one card, its groups under quiet headings, only with what can do something now. */
function SubjectSettings({ subject }: { subject: Subject }) {
    const { preferences } = usePreferences();
    if (subject.id === "general") return <GeneralSettings />;
    return (
        <Card as="section" className="profile-section">
            <div className="settings-rows">
                {sectionsOf(subject, preferences).map(({ title, defs }) => (
                    <Fragment key={defs[0].key}>
                        {title && <h2 className="settings-group-title">{t(title)}</h2>}
                        {defs.map(def => (
                            <Fragment key={def.key}>
                                {def.kind === "countries" ? <FoodCountries def={def} /> : def.kind !== "hour" ? <Setting def={def} />
                                    : def.key === "foodTimelineFrom" && <TimelineSetting from={def} to={SETTINGS.find(s => s.key === "foodTimelineTo")!} />}
                                {def.key === "insights" && <InsightTopics />}
                            </Fragment>
                        ))}
                    </Fragment>
                ))}
                {subject.id === "notifications" && <TestEmailRow />}
            </div>
        </Card>
    );
}

export default SubjectSettings;
