import EmptyState from "../../../components/ui/EmptyState.tsx";
import Card from "../../../components/ui/Card.tsx";
import CardHeader from "../../../components/ui/CardHeader.tsx";
import Skeleton from "../../../components/general/Skeleton.tsx";
import { SET_RANGE } from "../../insights/analysis.ts";
import type { MuscleFocus } from "../transforms.ts";
import {t, tn} from "../../../i18n/index.ts";

/** Working sets per week per muscle over the last four weeks, against the usual 10–20 range. */
function MuscleFocusWidget({ focus, loading }: { focus: MuscleFocus; loading?: boolean }) {
    const max = Math.max(SET_RANGE.high, ...focus.muscles.map(m => m.setsPerWeek));
    const pct = (v: number) => `${(v / max) * 100}%`;
    const sessions = [
        focus.strengthSessions ? tn(focus.strengthSessions, "{count} strength session", "{count} strength sessions") : null,
        focus.cardioSessions ? tn(focus.cardioSessions, "{count} cardio session", "{count} cardio sessions") : null,
    ].filter(Boolean).join(" · ");

    return (
        <Card className="muscle-widget" aria-busy={loading || undefined}>
            <CardHeader title={t("Training focus")} subtitle={loading ? "\u00a0" : [t("Last 4 weeks"), sessions].filter(Boolean).join(" · ")} />
            {loading ? <Skeleton height="17rem" radius="var(--radius-md)" />
                : focus.muscles.length === 0
                    ? <EmptyState>{t("No strength training in the last four weeks.")}</EmptyState>
                    : (
                        <>
                            <div className="muscle-scale" aria-hidden>
                                <span>{t("Sets per week")}</span>
                                <span className="muscle-scale-band" style={{ left: pct(SET_RANGE.low), width: pct(SET_RANGE.high - SET_RANGE.low) }}>
                                    {SET_RANGE.low}–{SET_RANGE.high}
                                </span>
                            </div>
                            <ul className="muscle-bars">
                                {focus.muscles.map(m => (
                                    <li key={m.muscle} className="muscle-row">
                                        <span className="muscle-name">{m.muscle}</span>
                                        <span className="muscle-track">
                                            <span className="muscle-band" style={{ left: pct(SET_RANGE.low), width: pct(SET_RANGE.high - SET_RANGE.low) }} />
                                            <span className={`muscle-fill${m.setsPerWeek < SET_RANGE.low ? " low" : ""}`} style={{ width: pct(m.setsPerWeek) }} />
                                        </span>
                                        <span className="muscle-value">{m.setsPerWeek}</span>
                                    </li>
                                ))}
                            </ul>
                            {focus.untrained.length > 0 && (
                                <p className="muscle-untrained">{t("Not trained: {value}", { value: focus.untrained.join(", ") })}</p>
                            )}
                        </>
                    )}
        </Card>
    );
}

export default MuscleFocusWidget;
