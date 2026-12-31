import { useId, useRef, useState } from "react";
import Button from "./Button.tsx";
import { DateSheet } from "./DatePicker.tsx";
import { shortDay } from "./pickers.ts";
import { t } from "../../i18n/index.ts";

interface DateButtonProps {
    /** yyyy-MM-dd, or "" with `empty`. */
    value: string;
    onChange: (date: string) => void;
    /** Titles the calendar. */
    label: string;
    /** The id of the text beside it, which names it together with the day. */
    labelledBy?: string;
    min?: string;
    max?: string;
    /** No date is an answer too: what it's called ("Still sick"). Offered under the calendar. */
    empty?: string;
}

/** A date in a row of its own (`SettingRow`): a quiet button that says the day ("Today", "19 Dec") and opens the calendar. In a form with boxes it's a `DatePicker`. */
function DateButton({ value, onChange, label, labelledBy, min, max, empty }: DateButtonProps) {
    const id = useId();
    const ref = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    return (
        <>
            <Button ref={ref} id={id} variant="soft" size="sm" aria-haspopup="dialog" aria-expanded={open}
                aria-labelledby={labelledBy && `${labelledBy} ${id}`} onClick={() => setOpen(o => !o)}>
                {value ? shortDay(value) : empty ?? t("Pick a date")}
            </Button>
            {open && (
                <DateSheet anchor={ref} title={label} value={value || null} min={min} max={max} clearable={!!empty} clearLabel={empty}
                    onPick={onChange} onClose={() => { setOpen(false); ref.current?.focus(); }} />
            )}
        </>
    );
}

export default DateButton;
