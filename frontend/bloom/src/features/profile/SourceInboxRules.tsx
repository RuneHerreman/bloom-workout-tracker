import { useRef, useState } from "react";
import { SlidersHorizontal } from "../../components/icons/index.tsx";
import Chip from "../../components/ui/Chip.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Select from "../../components/ui/Select.tsx";
import Button from "../../components/ui/Button.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import type { EverydayRuleData, InboxMode } from "../google-health/api.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { CATEGORIES, categoryLabel } from "../activity-inbox/inboxFilters.ts";
import EverydayRules from "./EverydayRules.tsx";
import {t} from "../../i18n/index.ts";

export interface InboxRules {
    mode: InboxMode;
    minMinutes: number;
    categories: string[];
    /** Left out when saving keeps them. */
    everydayRules?: EverydayRuleData[];
}

const MODES: { value: InboxMode; label: string }[] = [
    { value: "Inbox", label: t("Ask me") },
    { value: "Auto", label: t("Log automatically") },
    { value: "Off", label: t("Don't fetch") },
];

/** What happens to the workouts a connected app reports (Google Health, Strava, intervals.icu). Saved as soon as it changes. */
function SourceInboxRules({ id, mode: initialMode, minMinutes: initialMinutes, categories: initialCategories, everydayRules: initialEveryday, onSave }: InboxRules & {
    /** Tells the rows of several apps apart. */
    id: string;
    onSave: (rules: InboxRules) => Promise<void>;
}) {
    const [mode, setMode] = useState(initialMode);
    const [minMinutes, setMinMinutes] = useState(initialMinutes);
    const [categories, setCategories] = useState(initialCategories);
    const [everydayRules, setEverydayRules] = useState(initialEveryday ?? []);
    const everydayOn = useFeature("everydayActivity");
    const [error, setError] = useState<string | null>(null);

    async function save(next: Partial<InboxRules>) {
        const rules: InboxRules = { mode: next.mode ?? mode, minMinutes: next.minMinutes ?? minMinutes, categories: next.categories ?? categories };
        if (next.everydayRules) {
            rules.everydayRules = next.everydayRules;
            setEverydayRules(next.everydayRules);
        }
        setMode(rules.mode);
        setMinMinutes(rules.minMinutes);
        setCategories(rules.categories);
        setError(null);
        try {
            await onSave(rules);
        } catch {
            setError(t("Couldn't save that. Try again."));
        }
    }

    const toggle = (value: string) =>
        save({ categories: categories.includes(value) ? categories.filter(c => c !== value) : [...categories, value] });

    const rulesButton = useRef<HTMLButtonElement>(null);
    const [rulesOpen, setRulesOpen] = useState(false);
    const kinds = categories.length === 0 ? t("every kind") : categories.map(categoryLabel).join(", ").toLowerCase();
    const hint = mode === "Auto" ? t("{value}{value2}, {minMinutes}+ min; the rest wait", { value: kinds[0].toUpperCase(), value2: kinds.slice(1), minMinutes })
        : undefined;

    return (
        <>
            <SettingRow label={t("Workouts")} hint={hint}
                control={id => <>
                    {mode === "Auto" && (
                        <Button ref={rulesButton} size="sm" variant="ghost" iconOnly label={t("Rules")} icon={<SlidersHorizontal aria-hidden />}
                            aria-expanded={rulesOpen} onClick={() => setRulesOpen(o => !o)} />
                    )}
                    <Select aria-labelledby={id} size="sm" value={mode} options={MODES} onChange={value => save({ mode: value as InboxMode })} />
                </>} />
            {rulesOpen && mode === "Auto" && (
                <Sheet title={t("Log automatically")} subtitle={t("Others, and any that overlap a workout you logged, wait for you.")} anchor={rulesButton} width={20} onClose={() => setRulesOpen(false)}>
                    <div className="source-inbox-rules">
                        <Field label={t("Shortest workout")}>
                            <Input type="number" inputMode="numeric" min={0} max={600} suffix="min" value={minMinutes}
                                onChange={e => setMinMinutes(Math.max(0, Math.min(600, Number(e.target.value) || 0)))}
                                onBlur={() => save({ minMinutes })} />
                        </Field>
                        <div className="ui-field">
                            <span className="ui-field-label" id={`${id}-rule-kinds`}>{t("Kinds (none picked: all)")}</span>
                            <div className="source-inbox-rules-kinds" role="group" aria-labelledby={`${id}-rule-kinds`}>
                                {CATEGORIES.map(c => <Chip key={c.value} selected={categories.includes(c.value)} onClick={() => toggle(c.value)}>{c.label}</Chip>)}
                            </div>
                        </div>
                    </div>
                </Sheet>
            )}
            {everydayOn && mode !== "Off" && <EverydayRules rules={everydayRules} onChange={rules => void save({ everydayRules: rules })} />}
            {error && <div className="error-banner">{error}</div>}
        </>
    );
}

export default SourceInboxRules;
