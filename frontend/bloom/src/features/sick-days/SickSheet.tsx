import { useState, type FormEvent, type RefObject } from "react";
import { Trash2 } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import ChoiceList from "../../components/ui/ChoiceList.tsx";
import DatePicker from "../../components/ui/DatePicker.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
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

interface SickSheetProps {
    anchor: RefObject<HTMLElement | null>;
    /** The period to change; without one it adds one. */
    period?: SickPeriodData | null;
    /** "I'm better": asks for the last sick day only. */
    better?: boolean;
    /** The first day a new period starts out with; today without. */
    start?: string;
    /** A new period starts out as still going, not as a past one. */
    going?: boolean;
    /** Over a new period; "Add sick days" without. */
    title?: string;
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
function SickSheet({ anchor, period, better, start, going, title, onClose }: SickSheetProps) {
    const today = localToday();
    const [from, setFrom] = useState(period?.start ?? start ?? today);
    const [still, setStill] = useState(period ? period.end === null && !better : !!going);
    const [last, setLast] = useState(period?.end ?? (better && period && period.start < today ? shiftDate(today, -1) : today));
    const [choice, setChoice] = useState<ProgramReturnChoice | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const others = useSickPeriods().filter(p => p.id !== period?.id);

    const ending = period?.end === null && !still && last >= from ? period : null;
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
        const end = still ? null : last;
        if (!from || (!still && !last) || from > today || (end && end > today)) { setError(t("Pick today or an earlier day.")); return; }
        if (end && end < from) { setError(t("The last sick day can't be before the first.")); return; }
        if (sickBetween(others, from, end ?? "9999-12-31")) { setError(t("You already marked some of those days.")); return; }
        void run(async () => {
            if (!ending) return saveSickPeriod(period?.id ?? null, { start: from, end });
            if (from !== ending.start) await saveSickPeriod(ending.id, { start: from, end: null });
            return endSickPeriod(ending.id, { lastDay: last, today, program: picked });
        });
    }

    return (
        <Sheet title={better ? t("I'm better") : period ? t("Sick days") : title ?? t("Add sick days")} anchor={anchor} width={19} onClose={onClose}>
            <form className="sick-form" onSubmit={submit} noValidate>
                {better ? (
                    <Field label={t("Last sick day")}><DatePicker value={last} min={from} max={today} required onChange={setLast} aria-label={t("Last sick day")} /></Field>
                ) : (
                    <>
                        <FieldGrid>
                            <Field label={t("First sick day")}><DatePicker value={from} max={today} required onChange={setFrom} aria-label={t("First sick day")} /></Field>
                            {!still && <Field label={t("Last sick day")}><DatePicker value={last} min={from} max={today} required onChange={setLast} aria-label={t("Last sick day")} /></Field>}
                        </FieldGrid>
                        <Checkbox label={t("I'm still sick")} checked={still} onChange={e => setStill(e.target.checked)} />
                    </>
                )}
                {options.length > 0 && picked && <ChoiceList label={back.data!.name} options={options} value={picked} onChange={setChoice} />}
                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                <SheetActions>
                    {period && !better && (
                        <Button variant="ghost" iconOnly label={t("Delete")} icon={<Trash2 aria-hidden />} disabled={saving} onClick={() => void run(() => deleteSickPeriod(period.id))} />
                    )}
                    <Button variant="primary" type="submit" disabled={saving || (!!ending && back.loading)}>{saving ? t("Saving…") : t("Save")}</Button>
                </SheetActions>
            </form>
        </Sheet>
    );
}

export default SickSheet;
