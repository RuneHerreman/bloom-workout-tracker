import { useId, useState, type FormEvent } from "react";
import { ChevronDown } from "../../../components/icons/index.tsx";
import Card from "../../../components/ui/Card.tsx";
import Chip from "../../../components/ui/Chip.tsx";
import StatGrid from "../../../components/ui/StatGrid.tsx";
import { archiveGoal, deleteGoal, extendGoal, type GoalData } from "../api.ts";
import { formatGoalDate, formatValue, goalTitle, isPeriodic, neededPerWeek, nowText, outlookText, periodWord, rateText, shortEta } from "../goalText.ts";
import GoalBar from "./GoalBar.tsx";
import GoalChart from "./GoalChart.tsx";
import { dayFrom } from "../days.ts";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import DatePicker from "../../../components/ui/DatePicker.tsx";
import {t} from "../../../i18n/index.ts";

const STATUS = { Active: null, Achieved: "Reached", Missed: "Missed", Archived: "Archived" } as const;

function facts(g: GoalData): { label: string; value: string }[] {
    const p = g.progress!;
    const needed = neededPerWeek(g);
    const eta = p.eta ? shortEta(g) : p.projectedOn ? formatGoalDate(p.projectedOn) : null;
    return [
        ...(isPeriodic(g.kind)
            ? [
                { label: t("This {value}", { value: periodWord(g.kind) }), value: formatValue(g.kind, p.current ?? 0) },
                { label: t("In a row"), value: t("{value} of {value2}", { value: p.periodsDone ?? 0, value2: g.periods ?? 1 }) },
            ]
            : [
                { label: t("Now"), value: p.current == null ? "—" : formatValue(g.kind, p.current) },
                { label: t("Trend"), value: p.ratePerWeek == null ? "—" : rateText(g.kind, p.ratePerWeek) },
                ...(needed == null ? [] : [{ label: t("Needed"), value: rateText(g.kind, needed) }]),
            ]),
        ...(eta ? [{ label: p.eta ? t("Likely") : t("Projected"), value: eta }] : []),
        { label: t("Deadline"), value: g.deadline ? formatGoalDate(g.deadline) : "None" },
    ];
}

interface GoalCardProps {
    goal: GoalData;
    /** Of its exercise. */
    exercise?: string;
    startOpen?: boolean;
    /** Something changed on the server. */
    onChanged: () => Promise<void>;
}

/** One goal: what, how far and when; open, the chart, the numbers and what you can do with it. */
function GoalCard({ goal, exercise, startOpen = false, onChanged }: GoalCardProps) {
    const [open, setOpen] = useState(startOpen);
    const [extending, setExtending] = useState(false);
    const [deadline, setDeadline] = useState(() => dayFrom(30));
    const [deleting, setDeleting] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const bodyId = useId();
    const predictions = usePreferences().preferences.feedback.predictions;
    const title = goalTitle(goal, exercise);
    const done = goal.progress?.done ?? 0;
    const status = STATUS[goal.status];
    const missed = goal.status === "Missed";

    async function run(change: () => Promise<unknown>) {
        if (busy) return;
        setBusy(true);
        setError(null);
        try {
            await change();
            setExtending(false);
            await onChanged();
        } catch (e) {
            setError((e as { error?: string })?.error ?? t("Couldn't save, try again."));
        } finally {
            setBusy(false);
        }
    }

    function extend(e: FormEvent) {
        e.preventDefault();
        if (deadline) void run(() => extendGoal(goal.id, deadline));
    }

    const canExtend = missed || (goal.status === "Active" && goal.deadline != null);
    const actions = (
        <>
            {extending ? (
                <form className="goal-extend" onSubmit={extend}>
                    <div className="tool-field">
                        <span aria-hidden>{t("New deadline")}</span>
                        <DatePicker value={deadline} min={dayFrom(1)} required onChange={setDeadline} aria-label={t("New deadline")} />
                    </div>
                    <button type="button" className="goal-text-btn" onClick={() => setExtending(false)}>{t("Cancel")}</button>
                    <button type="submit" className="button-component green" disabled={busy}>{t("Save")}</button>
                </form>
            ) : (
                <div className="goal-actions">
                    {canExtend && <button type="button" className={missed ? "button-component green" : "goal-text-btn"} disabled={busy} onClick={() => setExtending(true)}>{t("Extend")}</button>}
                    {goal.status !== "Archived" && (missed || open) &&
                        <button type="button" className={missed ? "button-component modern" : "goal-text-btn"} disabled={busy} onClick={() => run(() => archiveGoal(goal.id))}>{t("Archive")}</button>}
                    {(open || goal.status === "Archived") &&
                        <button type="button" className="goal-text-btn danger" disabled={busy} onBlur={() => setDeleting(false)}
                            onClick={() => (deleting ? run(() => deleteGoal(goal.id)) : setDeleting(true))}>
                            {deleting ? t("Delete for good?") : t("Delete")}
                        </button>}
                </div>
            )}
            {error && <p className="goal-error" role="alert">{error}</p>}
        </>
    );

    if (goal.status === "Archived")
        return (
            <Card as="li" className="goal-card archived">
                <p className="goal-title">{title}</p>
                <p className="goal-outlook">{goal.achievedOn ? t("Reached on {value}", { value: formatGoalDate(goal.achievedOn) }) : t("Not reached")}</p>
                {actions}
            </Card>
        );

    return (
        <Card as="li" className={`goal-card${missed ? " missed" : ""}`} data-testid="goal-card">
            <h2 className="goal-heading">
                <button type="button" className="goal-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(o => !o)}>
                    <span className="goal-title">{title}</span>
                    {status && <Chip>{status}</Chip>}
                    <span className="goal-done">{Math.floor(done * 100)}%</span>
                    <ChevronDown size={16} className="goal-chevron" aria-hidden />
                </button>
            </h2>
            <GoalBar done={done} reached={goal.status === "Achieved"} />
            <p className="goal-now">{nowText(goal)}</p>
            <p className="goal-outlook">{outlookText(goal, new Date(), predictions)}</p>
            <div id={bodyId} hidden={!open} className="goal-body">
                {open && (
                    <>
                        {goal.progress!.points.length > 0
                            ? <GoalChart goal={goal} title={title} />
                            : <p className="goal-empty">{t("No data yet.")}</p>}
                        <StatGrid stats={facts(goal)} />
                    </>
                )}
            </div>
            {/* Missed says so in its chip; Extend and Archive wait until you open it, so the list stays short. */}
            {open && actions}
        </Card>
    );
}

export default GoalCard;
