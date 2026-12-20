import { Link } from "react-router-dom";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { InsightData } from "../api.ts";
import { CAVEAT, evidence, explanation, groups, headline, inGroup, isNight, outcomeAxis, predictorText, signedValue, standingText, tooBigText } from "../insightText.ts";
import { locale } from "../../../i18n/index.ts";
import {t} from "../../../i18n/index.ts";
import "../../../components/ui/ui.css";
import "../insight-notes.css";

const W = 360, H = 200, LEFT = 46, RIGHT = 10, TOP = 10, BOTTOM = 28;

/** "How do we know?": the days behind an insight, the groups compared, and the method. */
function InsightEvidence({ insight: i, onClose }: { insight: InsightData; onClose: () => void }) {
    return (
        <Overlay title={t("How do we know?")} onClose={onClose}>
            <div className="insight-evidence">
                <div>
                    <p className="ui-note-text">{headline(i)}</p>
                    <p className="ui-note-meta">{evidence(i)}</p>
                </div>
                <EvidenceChart insight={i} />
                <dl className="insight-groups">
                    {groups(i).map(g => (
                        <div key={g.label}>
                            <dt>{g.label}</dt>
                            <dd>{signedValue(i, g.median)}</dd>
                            <dd className="ui-note-meta">{t("median of {days} days", { days: g.days })}</dd>
                        </div>
                    ))}
                </dl>
                <p className="insight-evidence-text">{explanation(i)}</p>
                <p className="insight-evidence-text">{standingText(i)}</p>
                {i.exaggeration != null && <p className="insight-evidence-text">{tooBigText(i)}</p>}
                <p className="insight-evidence-text">{CAVEAT}</p>
                <Link className="ui-note-link" to={`/methods#${i.method}`}>{t("Read the full method")}</Link>
            </div>
        </Overlay>
    );
}

const niceUp = (v: number) => {
    const base = 10 ** Math.floor(Math.log10(v));
    return [1, 2, 3, 4, 6, 8, 10].map(m => m * base).find(m => m >= v)!;
};
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

/** Two groups: a box (middle half, median) over each group's days. An amount: every day and the fitted line. */
function EvidenceChart({ insight: i }: { insight: InsightData }) {
    const text = predictorText(i);
    const grouped = i.step == null;
    const yMax = niceUp(Math.max(0.1, ...i.points.map(p => Math.abs(p.y))));
    const xMax = niceUp(Math.max(0.1, ...i.points.map(p => Math.abs(p.x))));
    const mid = LEFT + (W - LEFT - RIGHT) / 2;
    const y = (v: number) => TOP + (1 - (v + yMax) / (2 * yMax)) * (H - TOP - BOTTOM);
    const x = (v: number) => mid + (v / xMax) * ((W - LEFT - RIGHT) / 2);
    const column = (first: boolean) => mid + (first ? -1 : 1) * (W - LEFT - RIGHT) / 4;
    const [more, less] = groups(i);
    const slope = grouped ? 0 : i.effect / i.step!;
    // Where the line leaves the chart, at the top or at the side.
    const xEnd = Math.min(xMax, slope === 0 ? xMax : yMax / Math.abs(slope));
    const night = isNight(i);
    const label = grouped
        ? night ? t("{value}: {more} against {value2}, one dot per night.", { value: outcomeAxis(i), more: text.more, value2: text.less.toLowerCase() })
            : t("{value}: {more} against {value2}, one dot per training day.", { value: outcomeAxis(i), more: text.more, value2: text.less.toLowerCase() })
        : night ? t("{value}, against {value2}, one dot per night.", { value: outcomeAxis(i), value2: text.axis!.toLowerCase() })
            : t("{value}, against {value2}, one dot per training day.", { value: outcomeAxis(i), value2: text.axis!.toLowerCase() });

    return (
        <figure className="insight-chart">
            <figcaption className="ui-note-meta">{outcomeAxis(i)}</figcaption>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
                {[yMax, yMax / 2, 0, -yMax / 2, -yMax].map(v => (
                    <g key={v}>
                        <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} className={v === 0 ? "insight-chart-zero" : "insight-chart-grid"} />
                        <text x={LEFT - 6} y={y(v)} dy="0.35em" textAnchor="end">{v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v)}`}</text>
                    </g>
                ))}
                {i.points.map((p, n) => (
                    <circle key={p.date} r={3} cy={y(p.y)} className="insight-chart-dot"
                        cx={grouped ? column(inGroup(i, p)) + ((n * 37) % 100 - 50) * 0.7 : x(p.x)}>
                        <title>{`${day(p.date)}: ${signedValue(i, p.y)}`}</title>
                    </circle>
                ))}
                {grouped ? [more, less].map((g, n) => g && (
                    <g key={g.label}>
                        <rect x={column(n === 0) - 44} width={88} y={y(g.q3)} height={y(g.q1) - y(g.q3)} rx={4} className="insight-chart-box" />
                        <line x1={column(n === 0) - 44} x2={column(n === 0) + 44} y1={y(g.median)} y2={y(g.median)} className="insight-chart-line" />
                        <text x={column(n === 0)} y={H - 8} textAnchor="middle">{g.label}</text>
                    </g>
                )) : (
                    <>
                        <line x1={x(-xEnd)} x2={x(xEnd)} y1={y(-xEnd * slope)} y2={y(xEnd * slope)} className="insight-chart-line" />
                        {[-xMax, 0, xMax].map(v => (
                            <text key={v} x={x(v)} y={H - 8} textAnchor={v < 0 ? "start" : v > 0 ? "end" : "middle"}>{v === 0 ? t("usual") : `${v > 0 ? "+" : "−"}${Math.abs(v)}`}</text>
                        ))}
                    </>
                )}
            </svg>
            {text.axis && <p className="ui-note-meta insight-chart-x">{text.axis}</p>}
        </figure>
    );
}

export default InsightEvidence;
