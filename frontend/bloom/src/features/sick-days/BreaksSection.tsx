import { useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bandage, Plus, Sick } from "../../components/icons/index.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import { shortDay } from "../../components/ui/pickers.ts";
import Sheet from "../../components/ui/Sheet.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { localToday } from "../body/api.ts";
import InjuryForm from "../injuries/InjuryForm.tsx";
import InjurySheet from "../injuries/InjurySheet.tsx";
import { useInjuries } from "../injuries/api.ts";
import { injuryName } from "../injuries/injuries.ts";
import { windowLabel } from "../insights/range.ts";
import { useSickPeriods } from "./api.ts";
import SickForm from "./SickForm.tsx";
import SickSheet from "./SickSheet.tsx";
import { breaksOf, EARLIER_SHOWN, type Break } from "./breaks.ts";
import { sickDaysBetween } from "./sickDays.ts";
import "./sick-days.css";
import { t, tn } from "../../i18n/index.ts";

type Open =
    | { what: "add"; kind: Break["kind"] }
    | { what: "all" }
    /** `over`: it asks for the last day only. `listed`: opened from the whole list, and closing goes back there. */
    | { what: "one"; item: Break; over?: boolean; listed?: boolean };

const nameOf = (b: Break) => (b.kind === "sick" ? t("Sick") : injuryName(b.injury));
const iconOf = (b: Break) => <span className="break-icon" aria-hidden>{b.kind === "sick" ? <Sick /> : <Bandage />}</span>;

function sinceOf(b: Break): string {
    const more = b.kind === "sick" ? tn(sickDaysBetween([b.period], b.start, localToday()), "{count} day", "{count} days")
        : b.injury.avoid.length ? tn(b.injury.avoid.length, "{count} exercise to avoid", "{count} exercises to avoid") : null;
    return [t("Since {date}", { date: shortDay(b.start) }), more].filter(Boolean).join(" · ");
}

function EarlierList({ items, label, onOpen }: { items: Break[]; label: string; onOpen: (at: HTMLElement, item: Break) => void }) {
    return (
        <ListCard flat label={label}>
            {items.map(b => (
                <ListCardItem key={b.id} leading={iconOf(b)} onClick={e => onOpen(e.currentTarget, b)}
                    trailing={<span className="ui-row-value">{b.end === b.start ? shortDay(b.start) : windowLabel(b.start, b.end!)}</span>}>
                    <span className="ui-row-title">{nameOf(b)}</span>
                </ListCardItem>
            ))}
        </ListCard>
    );
}

/** Sick days (#395) and injuries (#396) in one card: what's going on with its way out, and what's over. "Injury" in the + menu opens the form. */
function BreaksSection() {
    const on = useFeature("sickDays");
    const { now, earlier } = breaksOf(useSickPeriods(), useInjuries());
    const navigate = useNavigate();
    const { pathname, search, state } = useLocation();
    const asked = !!(state as { injury?: boolean } | null)?.injury;
    const add = useRef<HTMLButtonElement>(null);
    const all = useRef<HTMLButtonElement>(null);
    const anchor = useRef<HTMLElement | null>(null);
    const [picked, setPicked] = useState<Open | null>(null);
    if (!on) return null;

    const open = picked ?? (asked ? { what: "add", kind: "injury" } as const : null);
    const close = () => {
        if (open?.what === "one" && open.listed) { setPicked({ what: "all" }); return; }
        setPicked(null);
        if (asked) navigate({ pathname, search }, { replace: true, state: null });
        (open?.what === "add" ? add : open?.what === "all" ? all : anchor).current?.focus();
    };
    const show = (at: HTMLElement, item: Break, over?: boolean) => { anchor.current = at; setPicked({ what: "one", item, over }); };

    return (
        <Card as="section" className="profile-section" id="sick-days">
            <CardHeader title={t("Sick days and injuries")} action={
                <Button ref={add} size="sm" variant="soft" icon={<Plus aria-hidden />} aria-haspopup="dialog"
                    onClick={() => setPicked({ what: "add", kind: now.some(b => b.kind === "sick") ? "injury" : "sick" })}>{t("Add")}</Button>} />
            {now.length > 0 && (
                <ListCard flat label={t("Now")}>
                    {now.map(b => (
                        <ListCardItem key={b.id} className="break-now" leading={iconOf(b)} onClick={e => show(e.currentTarget, b)}
                            actions={<Button size="sm" variant="soft" aria-haspopup="dialog" onClick={e => show(e.currentTarget, b, true)}>{b.kind === "sick" ? t("I'm better") : t("It's healed")}</Button>}>
                            <span className="ui-row-title">{nameOf(b)}</span>
                            <span className="ui-row-sub">{sinceOf(b)}</span>
                        </ListCardItem>
                    ))}
                </ListCard>
            )}
            {earlier.length > 0 && (
                <div>
                    {now.length > 0 && <h3 className="break-earlier">{t("Earlier")}</h3>}
                    <EarlierList items={earlier.slice(0, EARLIER_SHOWN)} label={t("Earlier")} onOpen={show} />
                    {earlier.length > EARLIER_SHOWN && (
                        <Button ref={all} variant="link" className="break-all" aria-haspopup="dialog" onClick={() => setPicked({ what: "all" })}>{t("Show all {count}", { count: earlier.length })}</Button>
                    )}
                </div>
            )}

            {open?.what === "add" && (
                <Sheet title={t("Add")} anchor={add} width={open.kind === "injury" ? 27 : 19} onClose={close}>
                    <div className="break-add">
                        <Segmented label={t("What")} fill value={open.kind} onChange={kind => setPicked({ what: "add", kind })}
                            options={[{ value: "sick", label: t("Sick") }, { value: "injury", label: t("Injury") }]} />
                        {open.kind === "sick" ? <SickForm onClose={close} /> : <InjuryForm injury={null} onClose={close} />}
                    </div>
                </Sheet>
            )}
            {open?.what === "all" && earlier.length > EARLIER_SHOWN && (
                <Sheet title={t("Earlier")} anchor={all} width={22} onClose={close}>
                    <div className="break-list">
                        <EarlierList items={earlier} label={t("Earlier")} onOpen={(_, item) => setPicked({ what: "one", item, listed: true })} />
                    </div>
                </Sheet>
            )}
            {open?.what === "one" && (open.item.kind === "sick"
                ? <SickSheet anchor={open.listed ? all : anchor} period={open.item.period} better={open.over} onClose={close} />
                : <InjurySheet anchor={open.listed ? all : anchor} injury={open.item.injury} healed={open.over} onClose={close} />)}
        </Card>
    );
}

export default BreaksSection;
