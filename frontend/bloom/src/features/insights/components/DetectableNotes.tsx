import { Lightbulb, Ruler } from "../../../components/icons/index.tsx";
import { t, tn } from "../../../i18n/index.ts";
import { detectableText } from "../insightText.ts";
import { useDaysNeeded, useDetectable } from "../useInsights.ts";
import "../insight-notes.css";

/** How small a link Insights could have found where it found nothing (#249), so "nothing found" isn't read as "no link". */
function DetectableNotes({ outcome }: { outcome: "Strength" | "RunningPace" }) {
    const detectable = useDetectable(outcome);
    const needed = useDaysNeeded();
    // Until there are enough training days nothing is tested: say how many are still to come.
    if (needed != null && outcome === "Strength") return (
        <section className="insight-reach" aria-label={t("Insights")}>
            <Lightbulb size={16} className="insight-note-icon" aria-hidden />
            <p className="insight-note-meta insight-reach-title">{tn(needed, "Insights can start after {count} more training day.", "Insights can start after {count} more training days.")}</p>
        </section>
    );
    if (detectable.length === 0) return null;
    return (
        <section className="insight-reach" aria-label={t("What your data could have shown")}>
            <Ruler size={16} className="insight-note-icon" aria-hidden />
            <div className="insight-reach-body">
                <p className="insight-note-meta insight-reach-title">{t("Nothing found yet for these. The smallest link that could have shown up:")}</p>
                <ul className="insight-reach-list">
                    {detectable.map(d => <li key={`${d.outcome}.${d.predictor}`}>{detectableText(d)}</li>)}
                </ul>
            </div>
        </section>
    );
}

export default DetectableNotes;
