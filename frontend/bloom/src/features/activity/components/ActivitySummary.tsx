import { CloudSun } from "../../../components/icons/index.tsx";
import Card from "../../../components/ui/Card.tsx";
import StatGrid from "../../../components/ui/StatGrid.tsx";
import type { Streams } from "../activityData.ts";
import { analysisTiles } from "../summaryTiles.ts";
import { weatherParts } from "../weatherText.ts";
import {t} from "../../../i18n/index.ts";

/** The headline numbers, as the kit's stat tiles (like the logbook); a tile without data is left out. */
function ActivitySummary({ streams }: { streams: Streams }) {
    return (
        <Card className="activity-summary">
            <StatGrid stats={analysisTiles(streams)} />
            {streams.weather && (
                <p className="activity-weather">
                    <CloudSun size={16} aria-hidden />
                    {weatherParts(streams.weather).map(part => <span key={part}>{part}</span>)}
                    <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">{t("Open-Meteo")}</a>
                </p>
            )}
        </Card>
    );
}

export default ActivitySummary;
