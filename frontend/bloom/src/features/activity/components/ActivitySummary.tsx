import type { Streams } from "../activityData.ts";
import { summaryTiles } from "../summaryTiles.ts";

/** The headline numbers; a tile without data is left out. */
function ActivitySummary({ streams }: { streams: Streams }) {
    const tiles = summaryTiles(streams);

    return (
        <dl className="activity-summary">
            {tiles.map(t => (
                <div key={t.label} className="activity-stat">
                    <dt>{t.label}</dt>
                    <dd>{t.value}{t.unit && <span className="activity-stat-unit"> {t.unit}</span>}</dd>
                </div>
            ))}
        </dl>
    );
}

export default ActivitySummary;
