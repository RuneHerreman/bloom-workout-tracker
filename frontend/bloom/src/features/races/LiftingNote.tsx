import Button from "../../components/ui/Button.tsx";
import type { LiftingAdvice } from "../programs/lifting.ts";
import { WEEKDAYS } from "../programs/programMath.ts";
import type { ProgramDayData } from "../programs/types.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import { t, weekdayName } from "../../i18n/index.ts";

const day = (weekday: string) => weekdayName((WEEKDAYS as readonly string[]).indexOf(weekday));

/** Legs right before a hard run or ride: another order, else fewer leg sets. Nothing changes until it's accepted. */
export default function LiftingNote({ advice, templates, busy, onAccept, onDecline }: {
    advice: LiftingAdvice;
    templates: ReadonlyMap<string, WorkoutTemplate>;
    busy?: boolean;
    onAccept: (days: ProgramDayData[]) => void;
    onDecline: () => void;
}) {
    // After a swap the lifting is on the other day.
    const at = advice.kind === "swap" ? advice.with : advice.weekday;
    const name = templates.get(advice.days.find(d => d.weekday === at)?.templateId ?? "")?.name ?? "";
    return (
        <div className="ui-panel plan-note-card" role="group" aria-label={t("Legs before a hard session")}>
            <p>{advice.kind === "swap"
                ? t("{name} is the day before {day}'s hard session. Move it to {to}?", { name, day: day(advice.hard), to: day(advice.with) })
                : t("{name} is the day before {day}'s hard session. Do a third fewer leg sets?", { name, day: day(advice.hard) })}</p>
            <div className="plan-note-actions">
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onDecline}>{t("Leave it")}</Button>
                <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => onAccept(advice.days)}>{advice.kind === "swap" ? t("Move it") : t("Fewer sets")}</Button>
            </div>
        </div>
    );
}
