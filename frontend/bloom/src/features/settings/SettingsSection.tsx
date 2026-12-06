import { useId, useState } from "react";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { clearLeaderboardCache } from "../leaderboard/api.ts";
import type { PromptFrequency } from "./types.ts";
import { FREQUENCIES, SETTING_GROUPS, SETTINGS, hourLabel, isOn, patchFor, readSetting } from "./registry.ts";
import type { SettingDef } from "./registry.ts";

/** The timeline starts before it ends: the other end of the range limits the hours you can pick. */
function hourAllowed(key: string, hour: number, range: { foodTimelineFrom: number; foodTimelineTo: number }) {
    return key === "foodTimelineFrom" ? hour < range.foodTimelineTo : hour > range.foodTimelineFrom;
}

function SettingRow({ def }: { def: SettingDef }) {
    const { preferences, loaded, update } = usePreferences();
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const labelId = useId();
    const value = readSetting(preferences, def);

    async function save(next: unknown) {
        setSaving(true);
        setError(null);
        try {
            await update(patchFor(def, next));
            if (def.key === "showOnLeaderboard" || def.key === "leaderboard") clearLeaderboardCache();
        } catch {
            setError(`Couldn't save "${def.label}". Try again.`);
        } finally {
            setSaving(false);
        }
    }

    return (
        <>
            {error && <div className="error-banner">{error}</div>}
            <div className="profile-toggle-row">
                <div className="profile-toggle-text">
                    <span id={labelId} className="profile-toggle-label">{def.label}</span>
                    <span className="profile-toggle-hint">{def.hint(isOn(def, value))}</span>
                </div>
                {def.kind === "switch" ? (
                    <button type="button" role="switch" className="profile-switch" aria-checked={value === true}
                        aria-labelledby={labelId} disabled={!loaded || saving} onClick={() => save(!(value === true))}>
                        <span className="profile-switch-thumb" aria-hidden />
                    </button>
                ) : def.kind === "hour" ? (
                    <select className="profile-select" aria-labelledby={labelId} value={String(value)}
                        disabled={!loaded || saving} onChange={e => save(Number(e.target.value))}>
                        {Array.from({ length: 24 }, (_, h) => h).map(h => (
                            <option key={h} value={h} disabled={!hourAllowed(def.key, h, preferences.loggingAids)}>{hourLabel(h)}</option>
                        ))}
                    </select>
                ) : (
                    <select className="profile-select" aria-labelledby={labelId} value={value as PromptFrequency}
                        disabled={!loaded || saving} onChange={e => save(e.target.value)}>
                        {FREQUENCIES.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                    </select>
                )}
            </div>
        </>
    );
}

/** One group of settings as a profile-page section. Hidden while none of its features exist. */
function SettingsSection({ group, id }: { group: SettingDef["group"]; id: string }) {
    const meta = SETTING_GROUPS.find(g => g.group === group)!;
    const defs = SETTINGS.filter(s => s.group === group && s.available);
    if (defs.length === 0) return null;

    return (
        <section className="profile-section" id={id}>
            <div className="profile-section-head">
                <h2 className="profile-section-title">{meta.title}</h2>
                <p className="profile-section-desc">{meta.description}</p>
            </div>
            {defs.map(def => <SettingRow key={`${def.group}.${def.key}`} def={def} />)}
        </section>
    );
}

export default SettingsSection;
