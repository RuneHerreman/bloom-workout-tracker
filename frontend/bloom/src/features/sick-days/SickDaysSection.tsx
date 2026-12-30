import { useRef, useState } from "react";
import { Plus } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { formatEntryDate, localToday } from "../body/api.ts";
import { windowLabel } from "../insights/range.ts";
import { useSickPeriods, type SickPeriodData } from "./api.ts";
import SickSheet from "./SickSheet.tsx";
import { sickDaysBetween } from "./sickDays.ts";
import { t, tn } from "../../i18n/index.ts";

const daysOf = ({ start, end }: SickPeriodData) => {
    if (end === null) return t("Since {date}", { date: formatEntryDate(start) });
    return end === start ? formatEntryDate(start) : windowLabel(start, end);
};

/** Every sick period, to look back at and to put right (#395). */
function SickDaysSection() {
    const on = useFeature("sickDays");
    const periods = useSickPeriods();
    const anchor = useRef<HTMLElement | null>(null);
    const [open, setOpen] = useState<{ period: SickPeriodData | null } | null>(null);
    if (!on) return null;
    const show = (at: HTMLElement, period: SickPeriodData | null) => { anchor.current = at; setOpen({ period }); };
    return (
        <Card as="section" className="profile-section" id="sick-days">
            <CardHeader title={t("Sick days")} action={
                <Button size="sm" variant="soft" icon={<Plus aria-hidden />} onClick={e => show(e.currentTarget, null)}>{t("Add")}</Button>} />
            {periods.length === 0 ? <EmptyState>{t("No sick days marked.")}</EmptyState> : (
                <ListCard flat label={t("Sick days")}>
                    {periods.map(p => (
                        <ListCardItem key={p.id} onClick={e => show(e.currentTarget, p)}
                            trailing={tn(sickDaysBetween([p], p.start, p.end ?? localToday()), "{count} day", "{count} days")}>{daysOf(p)}</ListCardItem>
                    ))}
                </ListCard>
            )}
            {open && <SickSheet anchor={anchor} period={open.period} going={periods.every(p => p.end !== null)} onClose={() => { setOpen(null); anchor.current?.focus(); }} />}
        </Card>
    );
}

export default SickDaysSection;
