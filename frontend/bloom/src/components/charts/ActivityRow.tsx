import type { CSSProperties } from "react";
import { Bandage, Dumbbell, Run, Sick, Sleep, type Icon } from "../icons/index.tsx";
import Button from "../ui/Button.tsx";
import { rem } from "./chartBox.ts";
import "./charts.css";

export type ActivityKind = "sleep" | "strength" | "cardio" | "sick" | "injured";

/** A stretch something happened in: a night's sleep or a session in a day, sick days in a month. `start`/`end` in the chart's `t` units. */
export interface ActivitySpan {
    key: string;
    start: number;
    end: number;
    kind: ActivityKind;
    /** What it is and when ("Push day, 18:10–19:05"): the icon's name and tooltip. */
    label: string;
    /** Where its icon goes: that night's sleep, the session in the logbook, the activity's analysis. */
    href?: string;
}

const ICON: Record<ActivityKind, Icon> = { sleep: Sleep, strength: Dumbbell, cardio: Run, sick: Sick, injured: Bandage };

/** Placed by the chart: its own units (1/16 rem) from the row's left edge. */
export interface PlacedActivity extends ActivitySpan {
    left: number;
    width: number;
    /** Its icon's middle; null draws only the line. Left out: over the middle of the line. */
    icon?: number | null;
}

/**
 * The timeline above a chart, like Google Health's: each sleep, session or sick period a line from start to end in its colour,
 * its icon above the middle. The icon opens it (the sleep page for that night, the session, the activity).
 */
function ActivityRow({ items, style }: { items: PlacedActivity[]; style?: CSSProperties }) {
    return (
        <div className="ui-activity-row" style={style}>
            {items.map(a => {
                const Glyph = ICON[a.kind];
                const icon = <Glyph size={18} filled />;
                return (
                    <div key={a.key} className={`ui-activity ${a.kind}`} style={{ left: rem(a.left), width: rem(Math.max(2, a.width)), ...(a.icon == null ? {} : { "--icon-at": rem(a.icon - a.left) }) } as CSSProperties}>
                        <span className="ui-activity-line" aria-hidden />
                        {a.icon !== null && (a.href
                            ? <Button variant="ghost" size="sm" iconOnly label={a.label} icon={icon} to={a.href} className="ui-activity-icon" />
                            : <span className="ui-activity-icon" title={a.label} role="img" aria-label={a.label}>{icon}</span>)}
                    </div>
                );
            })}
        </div>
    );
}

export default ActivityRow;
