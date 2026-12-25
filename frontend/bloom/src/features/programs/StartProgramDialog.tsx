import { useState, type FormEvent, type RefObject } from "react";
import Button from "../../components/ui/Button.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import Field from "../../components/ui/Field.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import DatePicker from "../../components/ui/DatePicker.tsx";
import Select from "../../components/ui/Select.tsx";
import type { Race } from "../cardio-fuel/api.ts";
import SheetActions from "../../components/ui/SheetActions.tsx";
import {t} from "../../i18n/index.ts";

interface StartProgramDialogProps {
    name: string;
    today: string;
    anchor: RefObject<HTMLElement | null>;
    /** The program running now, which this one stops. */
    replaces?: string | null;
    /** Races saved under Cardio fuel: the program can end on one (#352). Empty when Cardio fuel is off. */
    races?: Race[];
    onStart: (date: string, repeats: boolean, race: Race | null) => void;
    onClose: () => void;
}

/** When a program starts and whether it starts over after its last week. */
function StartProgramDialog({ name, today, anchor, replaces, races = [], onStart, onClose }: StartProgramDialogProps) {
    const [date, setDate] = useState(today);
    const [repeats, setRepeats] = useState(false);
    const [raceId, setRaceId] = useState("");
    const ahead = races.filter(r => r.date > date);
    const race = ahead.find(r => r.id === raceId) ?? null;
    function submit(e: FormEvent) {
        e.preventDefault();
        onStart(date, repeats && !race, race);
    }
    return (
        <Sheet title={t("Start {name}", { name })} anchor={anchor} onClose={onClose}>
            <form className="program-start" onSubmit={submit}>
                <Field label={t("First day")}><DatePicker value={date} required onChange={setDate} /></Field>
                {ahead.length > 0 && (
                    <Field label={t("Race")}>
                        <Select value={race?.id ?? ""} onChange={setRaceId}
                            options={[{ value: "", label: t("No race") }, ...ahead.map(r => ({ value: r.id, label: `${r.name} · ${r.date}` }))]} />
                    </Field>
                )}
                {race ? <p className="program-muted">{t("The program ends on race day, {date}.", { date: race.date })}</p>
                    : <Checkbox label={t("Start over after the last week")} checked={repeats} onChange={e => setRepeats(e.target.checked)} />}
                {replaces && <p className="program-muted">{t("Stops “{replaces}”. Its workouts stay in your log.", { replaces })}</p>}
                <SheetActions><Button type="submit" variant="primary">{t("Start")}</Button></SheetActions>
            </form>
        </Sheet>
    );
}

export default StartProgramDialog;
