import { useRef, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import DataTable, { type Columns } from "../../components/ui/DataTable.tsx";
import InfoHint from "../../components/general/InfoHint.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { getRouteStreams } from "../activity/api.ts";
import { interpolate } from "../activity/activityData.ts";
import type { Race, RaceCourse } from "../cardio-fuel/api.ts";
import { useLoad } from "../insights/metric/useLoad.ts";
import { parseGpxTrackPoints } from "../logbook/gpxUtils.ts";
import { climbOf, clock, courseFrom, courseOver, paceSplits, runMinutes, speedText, type PaceSplit } from "./raceMath.ts";
import { t } from "../../i18n/index.ts";

interface Row extends PaceSplit { ran: number | null }
const round = (km: number) => Math.round(km * 10) / 10;

/** The run in parts of the same effort: slower up, a little faster down. After the race, what was run beside it. */
export default function RacePacing({ race, onCourse }: { race: Race; onCourse: (course: RaceCourse | null) => Promise<void> }) {
    const tri = race.sport === "Triathlon";
    const km = tri ? race.runKm : race.distanceKm;
    const [every, setEvery] = useState<"1" | "5">(km && km > 12 ? "5" : "1");
    const [error, setError] = useState("");
    const file = useRef<HTMLInputElement>(null);
    const workoutId = race.result?.workoutId ?? null;
    // No recording of it: nothing to lay beside the plan.
    const { data: streams } = useLoad(workoutId ? `race-run:${workoutId}` : null, () => getRouteStreams(workoutId!).catch(() => null));
    // Gone by without a recording: the plan has nothing left to say.
    if (!km || race.sport === "Cycling" || (race.result && !streams)) return null;

    const ranTo = (() => {
        const s = streams, times = s?.timeS;
        if (!s || !times || !s.distanceM.length) return null;
        const total = s.distanceM[s.distanceM.length - 1]!;
        // The watch never measures exactly the race's distance: spread what it did measure over it.
        return Math.abs(total / 1000 / km - 1) > 0.1 ? null : (at: number) => interpolate(s.distanceM, times, at / km * total) - times[0]!;
    })();
    // On a flat course every kilometre is the same: fives will do.
    const varies = !!race.course || !!ranTo, step = varies ? Number(every) : km > 5 ? 5 : 1;
    const rows: Row[] = paceSplits((tri ? runMinutes(race) : race.minutes) * 60, km, race.course, step)
        .map(s => ({ ...s, ran: ranTo ? ranTo(s.toKm) - ranTo(s.fromKm) : null }));
    const pace = (seconds: number, s: PaceSplit) => speedText("Run", s.toKm - s.fromKm, seconds).value;
    const columns: Columns<Row> = [
        { id: "km", accessorFn: s => step === 1 ? round(s.toKm) : `${round(s.fromKm)}–${round(s.toKm)}`, header: t("Km"), enableSorting: false, meta: { primary: true } },
        ...(race.course ? [{ id: "climb", accessorFn: (s: Row) => `${s.climbM! > 0 ? "+" : s.climbM! < 0 ? "−" : ""}${Math.abs(s.climbM!)} m`, header: t("Height"), enableSorting: false, meta: { align: "end" as const } }] : []),
        { id: "pace", accessorFn: s => pace(s.seconds, s), header: t("Pace"), enableSorting: false, meta: { align: "end" } },
        ...(ranTo ? [{ id: "ran", accessorFn: (s: Row) => pace(s.ran!, s), header: t("Ran"), enableSorting: false, meta: { align: "end" as const } }] : []),
        { id: "elapsed", accessorFn: s => clock(s.elapsed), header: t("Time"), enableSorting: false, meta: { align: "end" } },
    ];

    async function read(picked: File) {
        setError("");
        try {
            const points = parseGpxTrackPoints(await picked.text()), last = points[points.length - 1];
            if (!last) { setError(t("Bloom couldn’t read this file.")); return; }
            const whole = courseOver(points, km!);
            if (!whole) { setError(t("This course is {length} km, the run is {km} km.", { length: round(last.distanceKm), km: km! })); return; }
            const course = courseFrom(whole);
            if (!course) { setError(t("This file has no heights in it.")); return; }
            await put(course);
        } catch { setError(t("Bloom couldn’t read this file.")); }
    }

    async function put(course: RaceCourse | null) {
        setError("");
        try { await onCourse(course); } catch { setError(t("Couldn't save this. Try again.")); }
    }

    return (
        <Card as="section" className="race-pacing" aria-label={t("Pacing")}>
            <CardHeader title={tri ? t("Pacing the run") : t("Pacing")}
                info={<InfoHint title={t("Pacing")}>{t("Every part takes the same effort. With the course's GPX file, a climb gets more time and a descent a little less, by what running a slope costs (Minetti, 2002). A file of one lap is repeated.")}</InfoHint>}
                subtitle={race.course ? t("{meters} m of climbing", { meters: climbOf(race.course) }) : undefined}
                action={race.course ? <Button size="sm" variant="ghost" onClick={() => void put(null)}>{t("Remove course")}</Button>
                    : <Button size="sm" variant="soft" onClick={() => file.current?.click()}>{t("Add the course")}</Button>} />
            <input ref={file} type="file" accept=".gpx,.tcx" hidden aria-label={t("Course file (GPX or TCX)")}
                onChange={e => { const picked = e.target.files?.[0]; e.target.value = ""; if (picked) void read(picked); }} />
            {error && <p role="alert" className="ui-field-hint error">{error}</p>}
            {varies && km > 5 && <Segmented label={t("Split every")} size="sm" value={every} onChange={setEvery} options={[{ value: "1", label: "1 km" }, { value: "5", label: "5 km" }]} />}
            <DataTable label={t("Pacing")} columns={columns} data={rows} getRowId={s => String(s.fromKm)} density="compact" />
        </Card>
    );
}
