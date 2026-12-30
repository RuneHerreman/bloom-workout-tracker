import { useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Plus } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { formatEntryDate } from "../body/api.ts";
import { windowLabel } from "../insights/range.ts";
import { useInjuries, type InjuryData } from "./api.ts";
import { injuryName } from "./injuries.ts";
import InjurySheet from "./InjurySheet.tsx";
import { t } from "../../i18n/index.ts";

const daysOf = ({ start, end }: InjuryData) => {
    if (end === null) return t("Since {date}", { date: formatEntryDate(start) });
    return end === start ? formatEntryDate(start) : windowLabel(start, end);
};

/** Every injury (#396), now and before: mark one, change its exercises, end it. "Injury" in the + menu opens the form. */
function InjuriesSection() {
    const on = useFeature("sickDays");
    const injuries = useInjuries();
    const navigate = useNavigate();
    const { pathname, search, state } = useLocation();
    const asked = !!(state as { injury?: boolean } | null)?.injury;
    const add = useRef<HTMLSpanElement>(null);
    const anchor = useRef<HTMLElement | null>(null);
    const [open, setOpen] = useState<{ injury: InjuryData | null } | null>(null);
    if (!on) return null;
    const close = () => {
        setOpen(null);
        if (asked) navigate({ pathname, search }, { replace: true, state: null });
        anchor.current?.focus();
    };
    const show = (at: HTMLElement, injury: InjuryData | null) => { anchor.current = at; setOpen({ injury }); };
    return (
        <Card as="section" className="profile-section" id="injuries">
            <CardHeader title={t("Injuries")} action={
                <span ref={add}><Button size="sm" variant="soft" icon={<Plus aria-hidden />} onClick={e => show(e.currentTarget, null)}>{t("Add")}</Button></span>} />
            {injuries.length === 0 ? <EmptyState>{t("No injuries marked.")}</EmptyState> : (
                <ListCard flat label={t("Injuries")}>
                    {injuries.map(i => <ListCardItem key={i.id} onClick={e => show(e.currentTarget, i)} trailing={daysOf(i)}>{injuryName(i)}</ListCardItem>)}
                </ListCard>
            )}
            {(open || asked) && <InjurySheet anchor={open ? anchor : add} injury={open?.injury ?? null} onClose={close} />}
        </Card>
    );
}

export default InjuriesSection;
