import type { ReactNode } from "react";
import "./ui.css";

export interface Stat {
    label: string;
    value: ReactNode;
    unit?: string;
    /** A colour dot before the label (a stage, a macro). */
    color?: string;
    /** Its share of the group (0-100). When every stat of a group has one, the group shows a proportion bar. */
    share?: number;
    /** A small muted line under the value ("logged 3 weeks ago"). */
    note?: ReactNode;
    /** A small button under the value (log a new weight). */
    action?: ReactNode;
    /** `warn`: the value is stale or needs attention. */
    tone?: "warn";
}

export interface StatGroup {
    /** A small sans label over the group ("Duration", "Stages"). */
    label?: string;
    stats: Stat[];
}

function Stats({ stats }: { stats: Stat[] }) {
    return (
        <dl className="ui-stat-grid">
            {stats.map(s => (
                <div key={s.label} className={`ui-stat${s.tone ? ` ${s.tone}` : ""}`}>
                    <dt>{s.color && <span aria-hidden className="ui-stat-dot" style={{ background: s.color }} />}{s.label}</dt>
                    <dd>{s.value}{s.unit && <span className="ui-stat-unit"> {s.unit}</span>}</dd>
                    {s.note && <dd className="ui-stat-note">{s.note}</dd>}
                    {s.action && <dd className="ui-stat-action">{s.action}</dd>}
                </div>
            ))}
        </dl>
    );
}

/** One slice per stat, as wide as its share: the stages of a night, the macros of a day. */
function ShareBar({ stats }: { stats: Stat[] }) {
    return (
        <div className="ui-share-bar" role="img" aria-label={stats.map(s => `${s.label} ${s.share}%`).join(", ")}>
            {stats.map(s => <span key={s.label} style={{ flexGrow: s.share, background: s.color ?? "var(--chart-1)" }} />)}
        </div>
    );
}

/**
 * Label and value pairs, each in its own tinted cell, filling the row (`auto-fit`) so no row is half empty. Give
 * `stats`, or named `groups`; a group whose stats all have a `share` gets a proportion bar over its cells.
 */
function StatGrid({ stats, groups }: { stats?: Stat[]; groups?: StatGroup[] }) {
    if (!groups) return <Stats stats={stats ?? []} />;
    return (
        <div className="ui-stat-groups">
            {groups.map((g, i) => (
                <section key={g.label ?? i} className="ui-stat-group" aria-label={g.label}>
                    {g.label && <h3 className="ui-stat-group-label" aria-hidden>{g.label}</h3>}
                    {g.stats.length > 0 && g.stats.every(s => s.share !== undefined) && <ShareBar stats={g.stats} />}
                    <Stats stats={g.stats} />
                </section>
            ))}
        </div>
    );
}

export default StatGrid;
