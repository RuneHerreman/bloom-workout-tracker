import { useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import { useFeature } from "../../context/PreferencesContext.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { formatEntryDate, localToday } from "../body/api.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { getLogs } from "../logbook/api.ts";
import { getPrograms, getSessionPlans, moveProgramWorkout, skipProgramWorkouts } from "../programs/api.ts";
import { activeProgram } from "../programs/programMath.ts";
import { forgetSkipped, useSickPeriods, useSickVersion } from "./api.ts";
import SickSheet from "./SickSheet.tsx";
import { openWorkouts, sickNow } from "./sickDays.ts";
import "./sick-days.css";
import { t, tn } from "../../i18n/index.ts";

/** On the dashboard while someone is sick (#395): since when, the way out, and an offer to skip what's planned. */
function SickCard() {
    const on = useFeature("sickDays");
    const programs = useFeature("programs");
    const navigate = useNavigate();
    const location = useLocation();
    const { showToast } = useToast();
    const today = localToday();
    const period = sickNow(useSickPeriods());
    const version = useSickVersion();
    // The phone's + sheet asks for it: "I'm sick", or "I'm better" while sick.
    const asked = !!(location.state as { sick?: boolean } | null)?.sick;
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const button = useRef<HTMLButtonElement>(null);

    const { data: planned } = useLoad(on && programs && period ? `sick-planned:${period.start}:${today}:${version}` : null, async () => {
        const [all, logs, plans] = await Promise.all([getPrograms(), getLogs(), getSessionPlans()]);
        const program = activeProgram(all);
        return program && { id: program.id, dates: openWorkouts(program, logs, period!.start, today, plans) };
    }, undefined, true);

    if (!on) return null;
    const close = () => { setOpen(false); if (asked) navigate(location.pathname, { replace: true, state: null }); };
    const sheet = (open || asked) && <SickSheet anchor={button} period={period} better={!!period} title={t("I'm sick")} onClose={close} />;
    if (!period) return sheet || null;

    async function skip({ id, dates }: { id: string; dates: string[] }) {
        setBusy(true);
        try {
            await skipProgramWorkouts(id, { dates });
            showToast({
                message: tn(dates.length, "{count} workout skipped", "{count} workouts skipped"), actionLabel: t("Undo"),
                onAction: async () => { for (const date of dates) await moveProgramWorkout(id, date, { to: date }); forgetSkipped(); },
            });
        } catch { showToast({ message: t("Couldn't save, try again.") }); }
        finally { forgetSkipped(); setBusy(false); }
    }

    return (
        <Card as="section" className="dash-prompt" aria-labelledby="sick-title">
            <p id="sick-title" className="dash-prompt-title">{period.start === today ? t("Sick since today") : t("Sick since {date}", { date: formatEntryDate(period.start) })}</p>
            <div className="sick-actions">
                {!!planned?.dates.length && (
                    <Button variant="soft" size="sm" disabled={busy} onClick={() => void skip(planned)}>
                        {tn(planned.dates.length, "Skip {count} planned workout", "Skip {count} planned workouts")}
                    </Button>
                )}
                <Button ref={button} variant="soft" size="sm" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>{t("I'm better")}</Button>
            </div>
            {sheet}
        </Card>
    );
}

export default SickCard;
