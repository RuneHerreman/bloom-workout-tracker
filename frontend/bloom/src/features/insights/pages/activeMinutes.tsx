import { useMemo } from "react";
import { getActiveMinutes } from "../../health/api.ts";
import { shiftDate } from "../../food/timeline.ts";
import { activeMinutesModel } from "../activeMinutesModel.ts";
import InsightNotes from "../components/InsightNotes.tsx";
import MetricPage from "../metric/MetricPage.tsx";
import { loadingModel } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import type { MetricDef } from "../metrics.ts";
import { bucketStart } from "../range.ts";
import { rangeProps, usePeriod } from "./shared.ts";
import { t } from "../../../i18n/index.ts";

/** The API reads at most 2000 days at once: "All" goes back that far. */
const ALL_DAYS = 1990;

const RANGE_NOTE = (
    <>
        <p>{t("The World Health Organization advises adults 150 to 300 minutes of moderate movement a week, or half of that vigorous, or a mix.")}</p>
        <a href="https://www.ncbi.nlm.nih.gov/books/NBK566048/" target="_blank" rel="noreferrer">{t("WHO guidelines, 2020")}</a>
    </>
);

/** Moderate and vigorous minutes against the WHO's range (#394), with how much of it was logged. */
export function ActiveMinutesMetric({ def }: { def: MetricDef }) {
    const p = usePeriod(def);
    const from = bucketStart(p.from ?? shiftDate(p.today, -ALL_DAYS), "Week");
    const { data, loading, error } = useLoad(`active-minutes|${from}|${p.today}`, () => getActiveMinutes(from, p.today));
    const model = useMemo(() => (data
        ? activeMinutesModel(data, { from: p.from, today: p.today, bucket: p.bucket, rangeNote: RANGE_NOTE })
        : { ...loadingModel(p.bucket), loading, error }), [data, loading, error, p.from, p.today, p.bucket]);
    return <MetricPage title={def.title} model={model} {...rangeProps(p)} insights={<InsightNotes page="active-minutes" topic="Movement" max={2} />} />;
}
