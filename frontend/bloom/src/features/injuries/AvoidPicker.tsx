import { useRef, useState } from "react";
import { ChevronRight } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import Combobox from "../../components/ui/Combobox.tsx";
import Field from "../../components/ui/Field.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import { t } from "../../i18n/index.ts";

interface AvoidPickerProps {
    labelledBy: string;
    list: readonly { id: string; name: string; ticked: boolean }[];
    /** What isn't on the list yet. */
    others: readonly { id: string; name: string }[];
    loading: boolean;
    onTick: (ticks: Record<string, boolean>) => void;
}

/** "5 of 12": how many exercises to avoid. Pressing it opens the list to tick, with a search to add one. */
function AvoidPicker({ labelledBy, list, others, loading, onTick }: AvoidPickerProps) {
    const ref = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const ticked = list.filter(e => e.ticked).length;
    return (
        <>
            <Button ref={ref} id={`${labelledBy}-pick`} variant="soft" size="sm" busy={loading} iconEnd={<ChevronRight aria-hidden />} aria-haspopup="dialog" aria-expanded={open}
                aria-labelledby={`${labelledBy} ${labelledBy}-pick`} onClick={() => setOpen(o => !o)}>
                {loading ? t("Loading") : list.length ? t("{count} of {total}", { count: ticked, total: list.length }) : t("None")}
            </Button>
            {open && (
                <Sheet title={t("Exercises to avoid")} anchor={ref} width={19} onClose={() => { setOpen(false); ref.current?.focus(); }}>
                    <div className="injury-exercises">
                        <div className="injury-exercises-list" role="group" aria-label={t("Exercises to avoid")}>
                            {list.map(e => <Checkbox key={e.id} label={e.name} checked={e.ticked} onChange={x => onTick({ [e.id]: x.target.checked })} />)}
                        </div>
                        {list.length > 1 && (
                            <Button variant="link" className="injury-exercises-all" onClick={() => onTick(Object.fromEntries(list.map(e => [e.id, ticked === 0])))}>
                                {ticked > 0 ? t("Untick all") : t("Tick all")}
                            </Button>
                        )}
                        <Field label={t("Add an exercise")}>
                            <Combobox value="" placeholder={t("Search")} onChange={id => { if (id) onTick({ [id]: true }); }}
                                options={others.map(e => ({ value: e.id, label: e.name }))} />
                        </Field>
                    </div>
                </Sheet>
            )}
        </>
    );
}

export default AvoidPicker;
