import { createElement, useRef, useState } from "react";
import { X } from "../../components/icons/index.tsx";
import AddChip from "../../components/ui/AddChip.tsx";
import Button from "../../components/ui/Button.tsx";
import Select from "../../components/ui/Select.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import { CATEGORIES, categoryIcon, categoryLabel } from "../activity-inbox/inboxFilters.ts";
import type { EverydayRuleData } from "../google-health/api.ts";
import {t} from "../../i18n/index.ts";

/** The longest the API takes, longer than any ride to school: it stands for "any length". */
const ANY_LENGTH = 600;
const LENGTHS = [5, 10, 15, 20, 30, 45, 60, 90, 120];
/** What a new rule starts with. */
const FIRST_LENGTH = 15;

const upTo = (minutes: number) => (minutes >= ANY_LENGTH ? t("any length") : t("up to {count} min", { count: minutes }));
/** The usual lengths, and the one it has now when that isn't one of them (Bloom's suggestion can be 25). */
const lengthsWith = (minutes: number) => [...new Set([...LENGTHS, ANY_LENGTH, minutes])].sort((a, b) => a - b).map(m => ({ value: String(m), label: upTo(m) }));

/** Which activities of an app become everyday by themselves: a kind each, up to a length. Saved as soon as it changes. */
function EverydayRules({ rules, onChange }: { rules: EverydayRuleData[]; onChange: (rules: EverydayRuleData[]) => void }) {
    const button = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const set = (category: string, maxMinutes: number | null) => {
        const next = new Map(rules.map(r => [r.category, r.maxMinutes]));
        if (maxMinutes === null) next.delete(category); else next.set(category, maxMinutes);
        onChange(CATEGORIES.filter(c => next.has(c.value)).map(c => ({ category: c.value, maxMinutes: next.get(c.value)! })));
    };
    const free = CATEGORIES.filter(c => !rules.some(r => r.category === c.value));

    return (
        <>
            <SettingRow label={t("Everyday")}
                hint={rules.length > 0 ? rules.map(r => `${categoryLabel(r.category)} ${upTo(r.maxMinutes)}`).join(" · ") : t("Rides and walks to log without asking")}
                control={<Button ref={button} size="sm" variant="soft" aria-expanded={open} onClick={() => setOpen(o => !o)}>{rules.length > 0 ? t("Edit") : t("Add")}</Button>} />
            {open && (
                <Sheet title={t("Everyday")} anchor={button} width={20} onClose={() => setOpen(false)}>
                    <div className="everyday-rules">
                        {rules.length > 0 && (
                            <ul>
                                {rules.map(r => (
                                    <li key={r.category}>
                                        {createElement(categoryIcon(r.category), { size: 18, "aria-hidden": true })}
                                        <span>{categoryLabel(r.category)}</span>
                                        <Select size="sm" aria-label={categoryLabel(r.category)} value={String(r.maxMinutes)} options={lengthsWith(r.maxMinutes)}
                                            onChange={v => set(r.category, Number(v))} />
                                        <Button size="sm" variant="ghost" iconOnly label={t("Remove {name}", { name: categoryLabel(r.category) })} icon={<X aria-hidden />}
                                            onClick={() => set(r.category, null)} />
                                    </li>
                                ))}
                            </ul>
                        )}
                        {free.length > 0 && (
                            <div className="source-inbox-rules-kinds">
                                {free.map(c => <AddChip key={c.value} onClick={() => set(c.value, FIRST_LENGTH)}>{c.label}</AddChip>)}
                            </div>
                        )}
                    </div>
                </Sheet>
            )}
        </>
    );
}

export default EverydayRules;
