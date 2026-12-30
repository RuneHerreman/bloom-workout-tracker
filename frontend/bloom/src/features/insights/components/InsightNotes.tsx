import InfoHint from "../../../components/general/InfoHint.tsx";
import { useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp, Ruler } from "../../../components/icons/index.tsx";
import Button from "../../../components/ui/Button.tsx";
import InsightNote, { InsightNoteGone, InsightNoteLink, InsightReach, InsightStack, InsightThumbs } from "../../../components/ui/InsightNote.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import { saveInsightFeedback, type InsightData } from "../api.ts";
import type { InsightTopic } from "../../settings/types.ts";
import { detectableText, evidence, headline } from "../insightText.ts";
import { useDaysNeeded, useDetectable, useInsights, useRunningNeeds, type InsightOutcome } from "../useInsights.ts";
import InsightEvidence from "./InsightEvidence.tsx";
import { t, tn } from "../../../i18n/index.ts";

const TOPIC_NAME: Record<InsightTopic, string> = { Sleep: t("sleep"), Hrv: t("HRV and resting heart rate"), CheckIn: t("the check-in"), Weather: t("weather"), Load: t("training load"), Readiness: t("low readiness days"), Nutrition: t("food"), Movement: t("steps and movement") };

interface InsightNotesProps {
    /** The page it is on: keeps that page's height while loading. */
    page: string;
    /** Only these outcomes; all when left out. */
    outcomes?: InsightOutcome[];
    /** Only this topic, or these (the load page: `Load` and `CheckIn`); any when left out. */
    topic?: InsightTopic | InsightTopic[];
    /** At most this many, per outcome when `outcomes` is given. */
    max: number;
    /** Where nothing was found: the smallest link that could have shown up (#249). */
    reach?: boolean;
    /** Before there are enough training days: how many are still needed. */
    daysNeeded?: boolean;
    /** What the block is about, for screen readers. */
    label?: string;
}

/**
 * What goes together with how you perform (#91), as one block. On a metric page pass it as `insights`, so it comes last
 * and never pushes anything; nothing at all without something to say.
 */
function InsightNotes({ page, outcomes, topic, max, reach, daysNeeded, label }: InsightNotesProps) {
    const filter = { outcomes, topic };
    const { insights: all, loading } = useInsights(filter);
    const detectable = useDetectable(filter);
    const needed = useDaysNeeded(filter);
    const runningNeeds = useRunningNeeds(filter);
    const insights = outcomes ? outcomes.flatMap(o => all.filter(i => i.outcome === o).slice(0, max)) : all.slice(0, max);
    const waiting = daysNeeded && needed != null;
    const smallest = reach && !waiting ? detectable : [];
    return (
        <InsightStack name={page} loading={loading} empty={insights.length === 0 && !waiting && smallest.length === 0 && runningNeeds.length === 0}
            label={label ?? t("What goes together with your performance")}>
            {insights.map(i => <Note key={`${i.outcome}.${i.predictor}`} insight={i} />)}
            {runningNeeds.length > 0 && <InsightReach title={runningNeedsText(runningNeeds)} />}
            {waiting && <InsightReach title={tn(needed, "Insights can start after {count} more training day.", "Insights can start after {count} more training days.")} />}
            {smallest.length > 0 && (
                <InsightReach icon={<Ruler size={16} />} label={t("What your data could have shown")}
                    title={<>{t("No links found yet")}{" "}
                        <InfoHint help size={14} title={t("The smallest link that would show")} label={t("What your data could have shown")}>
                            <ul className="ui-note-list">{smallest.map(s => detectableText(s)).map(text => <li key={text}>{text}</li>)}</ul>
                        </InfoHint></>} />
            )}
        </InsightStack>
    );
}

/** Running is measured against the heart rate reserve, so without both ends there are no running insights. */
function runningNeedsText(needs: string[]): string {
    if (needs.length > 1) return t("Running insights need your resting and maximum heart rate: set them in your heart-rate zones.");
    return needs[0] === "MaxHr"
        ? t("Running insights need your maximum heart rate: set it in your heart-rate zones.")
        : t("Running insights need your resting heart rate: set it in your heart-rate zones or sync it from a device.");
}

function Note({ insight: i }: { insight: InsightData }) {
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

    const error = failed ? t("Couldn't save that. Try again.") : null;

    if (dismissed) {
        return (
            <InsightNoteGone error={error} actions={<>
                <InsightNoteLink onClick={() => save(useful, false)}>{t("Undo")}</InsightNoteLink>
                {i.topic && <InsightNoteLink onClick={mute}>{t("Don't show insights about {value}", { value: TOPIC_NAME[i.topic] })}</InsightNoteLink>}
            </>}>{t("Hidden until it changes.")}</InsightNoteGone>
        );
    }

    return (
        <>
            <InsightNote meta={evidence(i)} error={error} onDismiss={() => save(useful, true)} dismissLabel={t("Dismiss this insight")} actions={<>
                <Button variant="ghost" size="sm" iconOnly label={t("How do we know?")} icon={<CircleHelp aria-hidden />} aria-haspopup="dialog" onClick={() => setOpen(true)} />
                <InsightThumbs value={useful} onChange={v => save(v, false)} />
            </>}>{headline(i)}</InsightNote>
            {open && createPortal(<InsightEvidence insight={i} onClose={() => setOpen(false)} />, document.body)}
        </>
    );
}

export default InsightNotes;
