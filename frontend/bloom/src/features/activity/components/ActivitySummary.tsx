import Card from "../../../components/ui/Card.tsx";
import StatGrid from "../../../components/ui/StatGrid.tsx";
import type { Streams } from "../activityData.ts";
import { analysisTiles } from "../summaryTiles.ts";

/** The headline numbers, as the kit's stat tiles (like the logbook); a tile without data is left out. */
function ActivitySummary({ streams }: { streams: Streams }) {
    return <Card className="activity-summary"><StatGrid stats={analysisTiles(streams)} /></Card>;
}

export default ActivitySummary;
