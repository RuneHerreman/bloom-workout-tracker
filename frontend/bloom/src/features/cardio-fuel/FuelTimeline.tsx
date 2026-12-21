import { formatMinutes } from "./duration.ts";
import { t } from "../../i18n/index.ts";

export interface FuelMark {
    /** Minutes from the start. */
    at: number;
    /** A labelled moment (a gel, a new bottle); without it a small tick (a sip). */
    major?: boolean;
    /** A second line under the time ("Bottle 2"). */
    note?: string;
}

/** The session as a bar from start to finish, with what to take placed where it happens. */
export default function FuelTimeline({ minutes, marks, label }: { minutes: number; marks: FuelMark[]; label: string }) {
    const pos = (at: number) => Math.min(100, Math.max(0, (at / minutes) * 100));
    // Labels at the very ends hang inwards so they never stick out of the card.
    const align = (p: number) => (p < 8 ? " is-start" : p > 92 ? " is-end" : "");
    return (
        <div className="fuel-timeline">
            <div className="fuel-timeline-ends" aria-hidden><span>{formatMinutes(minutes)}</span></div>
            <ol className="fuel-timeline-track" aria-label={label}>
                {marks.map((m, i) => {
                    const p = pos(m.at);
                    return (
                        <li key={i} className={`fuel-timeline-mark${m.major ? " is-major" : ""}${align(p)}`} style={{ left: `${p}%` }}
                            aria-label={[formatMinutes(m.at), m.note ?? (m.major ? "" : t("sip"))].filter(Boolean).join(" ")}>
                            <span className="fuel-timeline-dot" aria-hidden />
                            {m.major && (
                                <span className="fuel-timeline-label" aria-hidden>
                                    {formatMinutes(m.at)}
                                    {m.note && <small>{m.note}</small>}
                                </span>
                            )}
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
