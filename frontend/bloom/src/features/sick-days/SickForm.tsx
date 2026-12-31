import { useState, type FormEvent } from "react";
import { Trash2 } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import ChoiceList from "../../components/ui/ChoiceList.tsx";
import DateButton from "../../components/ui/DateButton.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import { localToday } from "../body/api.ts";
import { shiftDate } from "../food/timeline.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import {
    deleteSickPeriod, endSickPeriod, getSickReturn, saveSickPeriod, useSickPeriods, useSickVersion,
    type ProgramReturnChoice, type SickPeriodData, type SickReturnProgramData,
} from "./api.ts";
import { sickBetween } from "./sickDays.ts";
import "./sick-days.css";
import { t } from "../../i18n/index.ts";

export interface SickFormProps {
    /** The period to change; without one it adds one. */
    period?: SickPeriodData | null;
    /** "I'm better": asks for the last sick day only. */
    better?: boolean;
    /** The first day a new period starts out with; today without. */
    start?: string;
    onClose: () => void;
}

/** What each choice means for this program: "Continue with week 2". */
function choices({ options }: SickReturnProgramData): { value: ProgramReturnChoice; label: string }[] {
    const leftOff = options.some(o => o.choice === "ContinueWhereLeftOff");
    return options.map(({ choice, week }) => ({
        value: choice,
        label: week === null ? t("Stay on schedule: the program is over")
            : choice === "RepeatLastWeek" ? t("Repeat week {week}", { week })
            : choice === "ContinueWhereLeftOff" || !leftOff ? t("Continue with week {week}", { week })
            : t("Stay on schedule: week {week}", { week }),
    }));
}

/**
 * The days someone was sick (#395): from when, and until when or still going. Ending one also asks where to pick the
 * program up, when workouts were skipped for it.
 */
function SickForm({ period, better, start, onClose }: SickFormProps) {
    const today = localToday();
    const [from, setFrom] = useState(period?.start ?? start ?? today);
    /** "" = still sick. */
    const [last, setLast] = useState(period?.end ?? (better && period ? (period.start < today ? shiftDate(today, -1) : today) : ""));
    const [choice, setChoice] = useState<ProgramReturnChoice | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const others = useSickPeriods().filter(p => p.id !== period?.id);

    const ending = period?.end === null && last && last >= from ? period : null;
    const version = useSickVersion();
    const back = useLoad(ending ? `sick-return:${ending.id}:${last}:${version}` : null, () => getSickReturn(ending!.id, last, today), undefined, true);
    const options = ending && back.data ? choices(back.data) : [];
    const picked = options.find(o => o.value === choice)?.value ?? options[0]?.value ?? null;

    async function run(save: () => Promise<unknown>) {
        setError(null);
        setSaving(true);
        try { await save(); onClose(); }
        catch (e) {
            setSaving(false);
            setError((e as { error?: string })?.error ?? t("Couldn't save, try again."));
        }
    }

    function submit(e: FormEvent) {
        e.preventDefault();
        if (saving) return;
        const end = last || null;
        if (end && end < from) { setError(t("The last sick day can't be before the first.")); return; }
        if (sickBetween(others, from, end ?? "9999-12-31")) { setError(t("You already marked some of those days.")); return; }
        void run(async () => {
            if (!ending) return saveSickPeriod(period?.id ?? null, { start: from, end });
            if (from !== ending.start) await saveSickPeriod(ending.id, { start: from, end: null });
            return endSickPeriod(ending.id, { lastDay: last, today, program: picked });
        });
    }

    return (
        <form className="break-form" onSubmit={submit} noValidate>
            <div>
                {better ? (
                    <SettingRow label={t("Last sick day")} control={id => <DateButton label={t("Last sick day")} labelledBy={id} value={last} min={from} max={today} onChange={setLast} />} />
                ) : (
                    <>
                        <SettingRow label={t("From")} control={id => <DateButton label={t("First sick day")} labelledBy={id} value={from} max={today} onChange={setFrom} />} />
                        <SettingRow label={t("Until")} control={id => <DateButton label={t("Last sick day")} labelledBy={id} value={last} min={from} max={today} empty={t("Still sick")} onChange={setLast} />} />
                    </>
                )}
            </div>
            {options.length > 0 && picked && <ChoiceList label={back.data!.name} options={options} value={picked} onChange={setChoice} />}
            {error && <p className="ui-field-hint error" role="alert">{error}</p>}
            <SheetActions>
                {period && !better && (
                    <Button variant="ghost" iconOnly label={t("Delete")} icon={<Trash2 aria-hidden />} disabled={saving} onClick={() => void run(() => deleteSickPeriod(period.id))} />
                )}
                <Button variant="primary" type="submit" disabled={saving || (!!ending && back.loading)}>{saving ? t("Saving…") : t("Save")}</Button>
            </SheetActions>
        </form>
    );
}

export default SickForm;
