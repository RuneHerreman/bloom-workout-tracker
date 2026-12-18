import { Ruler } from "../../../components/icons/index.tsx";
import { t } from "../../../i18n/index.ts";
import { detectableText } from "../insightText.ts";
import { useDetectable } from "../useInsights.ts";
import "../insight-notes.css";

/** How small a link Insights could have found where it found nothing (#249), so "nothing found" isn't read as "no link". */
function DetectableNotes({ outcome }: { outcome: "Strength" | "RunningPace" }) {
    const detectable = useDetectable(outcome);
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
