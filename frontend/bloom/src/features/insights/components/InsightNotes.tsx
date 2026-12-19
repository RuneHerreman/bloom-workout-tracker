import { useState } from "react";
import { createPortal } from "react-dom";
import { Lightbulb, ThumbsDown, ThumbsUp, X } from "../../../components/icons/index.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { useRememberedHeight } from "../../../hooks/useRememberedHeight.ts";
import { saveInsightFeedback, type InsightData } from "../api.ts";
import type { InsightTopic } from "../../settings/types.ts";
import { evidence, headline } from "../insightText.ts";
import { useInsights } from "../useInsights.ts";
import InsightEvidence from "./InsightEvidence.tsx";
import "../insight-notes.css";
import {t} from "../../../i18n/index.ts";

const TOPIC_NAME: Record<InsightTopic, string> = { Sleep: t("sleep"), Hrv: t("HRV and resting heart rate"), CheckIn: t("the check-in"), Weather: t("weather"), Load: t("training load"), Readiness: t("low readiness days"), Nutrition: t("food") };

/** What goes together with how you perform (#91), at most `max` at once; nothing at all without an insight. */
function InsightNotes({ outcome, max }: { outcome?: "Strength" | "Volume" | "RunningPace"; max: number }) {
    const { insights: all, loading } = useInsights(outcome);
    const insights = all.slice(0, max);
    const { ref, height } = useRememberedHeight<HTMLElement>(`insights.${outcome ?? "all"}.${max}`, !loading);
    // Keeps the room it took last time; nothing when there was no insight.
    if (loading && height > 0) return <Skeleton height={height} radius="var(--widget-border-radius)" />;
    if (insights.length === 0) return null;
    return (
        <section ref={ref} className="insight-notes" aria-label={t("What goes together with your performance")}>
            {insights.map(i => <InsightNote key={`${i.outcome}.${i.predictor}`} insight={i} />)}
        </section>
    );
}

function InsightNote({ insight: i }: { insight: InsightData }) {
    const { preferences, update } = usePreferences();
    const [useful, setUseful] = useState(i.useful);
    const [dismissed, setDismissed] = useState(false);
    const [open, setOpen] = useState(false);
    const [failed, setFailed] = useState(false);

    async function save(nextUseful: boolean | null, nextDismissed: boolean) {
        const before = [useful, dismissed] as const;
        setUseful(nextUseful);
        setDismissed(nextDismissed);
        setFailed(false);
        try {
            await saveInsightFeedback(i, nextUseful, nextDismissed);
        } catch {
            setUseful(before[0]);
            setDismissed(before[1]);
            setFailed(true);
        }
    }

    async function mute() {
        setFailed(false);
        try {
            // The topic hides it from here on; without the dismissal it's back as soon as the topic is.
            await update({ feedback: { mutedInsightTopics: [...preferences.feedback.mutedInsightTopics, i.topic!] } });
            await saveInsightFeedback(i, useful, false);
        } catch {
            setFailed(true);
        }
    }

    const error = failed && <p className="insight-note-error" role="alert">{t("Couldn't save that. Try again.")}</p>;

    if (dismissed) {
        return (
            <div className="insight-note insight-note-gone" role="status">
                <p className="insight-note-meta">{t("Hidden until it changes.")}</p>
                <div className="insight-note-actions">
                    <button type="button" className="insight-note-link" onClick={() => save(useful, false)}>{t("Undo")}</button>
                    {i.topic && <button type="button" className="insight-note-link" onClick={mute}>{t("Don't show insights about {value}", { value: TOPIC_NAME[i.topic] })}</button>}
                </div>
                {error}
            </div>
        );
    }

    return (
        <div className="insight-note">
            <Lightbulb size={16} className="insight-note-icon" aria-hidden />
            <div className="insight-note-body">
                <p className="insight-note-text">{headline(i)}</p>
                <p className="insight-note-meta">{evidence(i)}</p>
                <div className="insight-note-actions">
                    <button type="button" className="insight-note-link" aria-haspopup="dialog" onClick={() => setOpen(true)}>{t("How do we know?")}</button>
                    <span className="insight-note-thumbs" role="group" aria-label={t("Is this useful?")}>
                        <button type="button" aria-label={t("Useful")} title={t("Useful")} aria-pressed={useful === true} onClick={() => save(useful === true ? null : true, false)}><ThumbsUp size={15} aria-hidden /></button>
                        <button type="button" aria-label={t("Not useful")} title={t("Not useful")} aria-pressed={useful === false} onClick={() => save(useful === false ? null : false, false)}><ThumbsDown size={15} aria-hidden /></button>
                    </span>
                </div>
                {error}
            </div>
            <button type="button" className="insight-note-x" aria-label={t("Dismiss this insight")} title={t("Dismiss")} onClick={() => save(useful, true)}><X size={16} aria-hidden /></button>
            {open && createPortal(<InsightEvidence insight={i} onClose={() => setOpen(false)} />, document.body)}
        </div>
    );
}

export default InsightNotes;
