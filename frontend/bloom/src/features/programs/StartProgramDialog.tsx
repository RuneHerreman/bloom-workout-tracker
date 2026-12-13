import { useState, type FormEvent, type RefObject } from "react";
import Button from "../../components/ui/Button.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Sheet from "../../components/ui/Sheet.tsx";

interface StartProgramDialogProps {
    name: string;
    today: string;
    anchor: RefObject<HTMLElement | null>;
    /** The program running now, which this one stops. */
    replaces?: string | null;
    onStart: (date: string, repeats: boolean) => void;
    onClose: () => void;
}

/** When a program starts and whether it starts over after its last week. */
function StartProgramDialog({ name, today, anchor, replaces, onStart, onClose }: StartProgramDialogProps) {
    const [date, setDate] = useState(today);
    const [repeats, setRepeats] = useState(false);
    function submit(e: FormEvent) {
        e.preventDefault();
        onStart(date, repeats);
    }
    return (
        <Sheet title={`Start ${name}`} anchor={anchor} onClose={onClose}>
            <form className="program-start" onSubmit={submit}>
                <Field label="First day"><Input type="date" value={date} required onChange={e => setDate(e.target.value)} /></Field>
                <Checkbox label="Start over after the last week" checked={repeats} onChange={e => setRepeats(e.target.checked)} />
                {replaces && <p className="program-muted">{`Stops “${replaces}”. Its workouts stay in your log.`}</p>}
                <Button type="submit" variant="primary">Start</Button>
            </form>
        </Sheet>
    );
}

export default StartProgramDialog;
