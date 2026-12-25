import { Fragment, useState } from "react";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { clearLeaderboardCache } from "../leaderboard/api.ts";
import type { InsightTopic, PromptFrequency } from "./types.ts";
import { forgetSeries } from "../insights/api.ts";
import { FREQUENCIES, SETTING_GROUPS, SETTINGS, hourLabel, patchFor, readSetting, missingFor } from "./registry.ts";
import type { SettingDef } from "./registry.ts";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import Select from "../../components/ui/Select.tsx";
import Chip from "../../components/ui/Chip.tsx";
import { Check } from "../../components/icons/index.tsx";
import { t } from "../../i18n/index.ts";

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** Saves one setting, with the side effects some of them need, and keeps the error for the row. */
function useSave(def: SettingDef) {
    const { update } = usePreferences();
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    async function save(next: unknown, which = def) {
        setSaving(true);
        setError(null);
        try {
            await update(patchFor(which, next));
            forgetSeries();
            if (which.key === "showOnLeaderboard" || which.key === "leaderboard") clearLeaderboardCache();
        } catch {
            setError(t("Couldn't save \"{name}\". Try again.", { name: t(which.label) }));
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
    const hint = missing.length > 0 ? t("Needs {name}.", { name: missing.join(", ") }) : def.hint && t(def.hint);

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
];

/** What insights may be about: a switch per topic, indented under the Insights switch. */
function InsightTopics() {
    const { preferences, loaded, update } = usePreferences();
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { insights, mutedInsightTopics: muted } = preferences.feedback;
    if (!insights || !preferences.modules.trainingScience) return null;

    async function toggle(topic: InsightTopic) {
        setSaving(true);
        setError(null);
        try {
            await update({ feedback: { mutedInsightTopics: muted.includes(topic) ? muted.filter(m => m !== topic) : [...muted, topic] } });
            forgetSeries();
        } catch {
            setError(t("Couldn't save the insight topics. Try again."));
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="settings-sub" role="group" aria-label={t("Insights about")}>
            {INSIGHT_TOPICS.filter(x => (!x.health || preferences.modules.healthData) && (!x.nutrition || preferences.modules.nutrition) && (!x.cardio || preferences.modules.cardio)).map(topic => (
                <Chip key={topic.topic} icon={!muted.includes(topic.topic) ? <Check size={13} aria-hidden /> : undefined} selected={!muted.includes(topic.topic)} disabled={!loaded || saving} onClick={() => toggle(topic.topic)}>{t(topic.label)}</Chip>
            ))}
            {error && <p className="ui-field-hint error" role="alert">{error}</p>}
        </div>
    );
}

/** One group of settings as a card of rows. Hidden while none of its features exist. */
function SettingsSection({ group, id }: { group: SettingDef["group"]; id: string }) {
    const meta = SETTING_GROUPS.find(g => g.group === group)!;
    const { preferences } = usePreferences();
    // Meal ideas are one of the food suggestions, recovery speed part of training science: nothing to set while those are off.
    const defs = SETTINGS.filter(s => s.group === group && s.available
        && (s.key !== "mealIdeas" || preferences.feedback.foodSuggestions)
        && (s.key !== "recoverySpeed" || preferences.modules.trainingScience));
    if (defs.length === 0) return null;
    const to = defs.find(d => d.key === "foodTimelineTo");

    return (
        <Card as="section" className="profile-section" id={id}>
            <CardHeader title={t(meta.title)} subtitle={group === "modules" ? t(meta.description) : undefined} />
            <div className="settings-rows">
                {defs.map(def => (
                    <Fragment key={`${def.group}.${def.key}`}>
                        {def.kind === "hour"
                            ? def.key === "foodTimelineFrom" && to && <TimelineSetting from={def} to={to} />
                            : <Setting def={def} />}
                        {def.key === "insights" && <InsightTopics />}
                    </Fragment>
                ))}
            </div>
        </Card>
    );
}

export default SettingsSection;
