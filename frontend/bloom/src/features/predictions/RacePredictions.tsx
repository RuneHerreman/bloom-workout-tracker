import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { formatTime } from "../goals/goalText.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { getRacePredictions } from "./api.ts";
import { raceDetail, raceNote } from "./predictionText.ts";
import MethodLink from "../methods/MethodLink.tsx";
import DataTable, { type Columns } from "../../components/ui/DataTable.tsx";
import {t} from "../../i18n/index.ts";

type Race = NonNullable<Awaited<ReturnType<typeof getRacePredictions>>>["races"][number];
const COLUMNS: Columns<Race> = [
    { id: "race", accessorKey: "label", header: t("Race"), enableSorting: false, meta: { primary: true, sub: r => raceDetail(r) } },
    { id: "time", accessorFn: r => (r.seconds == null ? "–" : formatTime(r.seconds)), header: t("Time"), enableSorting: false, meta: { align: "end" } },
];

/** Race times from your best efforts; nothing at all when Predictions are off or there's nothing to go by. */
function RacePredictions() {
    const on = usePreferences().preferences.feedback.predictions;
    const { data } = useLoad(on ? "race-predictions" : null, getRacePredictions);
    if (!on || !data) return null;
    return (
        <Card as="section" className="metric-panel" aria-label={t("Race predictions")}>
            <CardHeader title={t("Race predictions")} />
            <DataTable label={t("Race predictions")} columns={COLUMNS} data={data.races} getRowId={r => r.key} density="compact" />
            <p className="metric-note">{raceNote(data)}</p>
            <MethodLink to="predictions" />
        </Card>
    );
}

export default RacePredictions;
