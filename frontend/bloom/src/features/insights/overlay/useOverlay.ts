import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import type { ChartOverlay } from "../../../components/charts/TimeChart.tsx";
import type { MetricKey, SectionKey } from "../metrics.ts";
import type { DataRow } from "../metric/model.ts";
import { useLoad } from "../metric/useLoad.ts";
import { bucketStart, toMs, type Bucket } from "../range.ts";
import { lastDay, overlayBuckets, overlaysFor, type OverlayDef, type OverlayPeriod, type Reading } from "./overlays.ts";
import { t } from "../../../i18n/index.ts";

/** What lies behind a graph, ready to draw and read. */
export interface Overlay {
    label: string;
    /** For a graph over dates; a night's own chart draws its readings itself. */
    chart?: ChartOverlay;
    /** Over the whole graph, while nothing is picked: its average, or why there is none. */
    rest: Reading & { label: string };
    /** At one point of the graph; `moment`: where the cursor is, on a chart that says so. */
    at: (index: number, moment?: number) => Reading & { label?: string };
    /** Next to a row of the list under the graph. */
    row: (row: DataRow) => string;
}

export interface OverlayChoice {
    key: string;
    title: string;
    /** What it is listed under among the others. */
    section?: SectionKey;
}

/** The second metric behind a page's graph (#389): what can be picked and what is. */
export interface OverlayState {
    suggested: OverlayChoice[];
    others: OverlayChoice[];
    picked: OverlayChoice | null;
    pick: (key: string | null) => void;
    overlay: Overlay | null;
}

const NONE: Reading = { value: "–" };
const NO_DATES: string[] = [];
export const readingText = (r: Reading) => (r.unit ? `${r.value} ${r.unit}` : r.value);

/** What the readout says of an overlay while nothing is picked. */
export function restOf(name: string, load: { loading: boolean; error: string | null }, average: Reading | null): Overlay["rest"] {
    if (load.loading) return { label: name, value: "…" };
    if (load.error) return { label: name, value: t("Couldn't load this.") };
    return average ? { label: t("{name}, average", { name }), ...average } : { label: name, value: t("No data in this period") };
}

/** The picked overlay lives in the address (?over=hrv), so a range, a reload or a shared link keeps it. */
export function useOverlayParam(): [string | null, (key: string | null) => void] {
    const [params, setParams] = useSearchParams();
    const pick = useCallback((key: string | null) => setParams(p => {
        const next = new URLSearchParams(p);
        if (key) next.set("over", key); else next.delete("over");
        return next;
    }, { replace: true }), [setParams]);
    return [params.get("over"), pick];
}

function useValues(def: OverlayDef | null, period: OverlayPeriod | null) {
    const asked = def && period ? def.ask(period) : null;
    const { data, loading, error } = useLoad(asked?.key ?? null, () => asked!.load(), asked?.peek);
    const buckets = useMemo(() => (def && period && data !== undefined ? overlayBuckets(def, data, period) : null), [def, period, data]);
    return { buckets, loading, error };
}

/**
 * The overlay of a graph over dates, on that graph's own days and buckets. Nothing is loaded until one is picked.
 * `page` is the metric the graph shows; null while there is no graph to lay anything behind.
 */
export function useOverlay(page: MetricKey | null, o: { starts: string[]; bucket: Bucket; today: string; window?: { from: string; to: string }; dayRows?: boolean }): OverlayState | null {
    const { preferences } = usePreferences();
    const [asked, pick] = useOverlayParam();
    const offered = useMemo(() => (page ? overlaysFor(page, preferences) : null), [page, preferences]);
    const def = offered ? [...offered.suggested, ...offered.others].find(x => x.key === asked) ?? null : null;
    const starts = page && o.starts.length ? o.starts : NO_DATES;
    const from = o.window?.from ?? starts[0], to = o.window?.to ?? (starts.length ? lastDay(starts, o.bucket, o.today) : undefined);
    const { bucket } = o;
    const period = useMemo(() => (from && to ? { from, to, bucket } : null), [from, to, bucket]);
    const days = useMemo(() => (from && to ? { from, to, bucket: "Day" as const } : null), [from, to]);
    const main = useValues(def, period);
    // The list can stay per day while the graph is averaged.
    const daily = useValues(o.dayRows ? def : null, days);
    const hide = !!def?.sensitive && preferences.privacy.hideSensitiveNumbers;

    const overlay = useMemo((): Overlay | null => {
        if (!def) return null;
        const read = (v: number | null | undefined, b: Bucket): Reading => (v == null ? NONE : hide ? { value: t("Hidden") } : def.format(v, b));
        const buckets = main.buckets ?? [];
        const values = new Map(buckets.map(b => [b.start, b.value]));
        const byDay = new Map((daily.buckets ?? []).map(b => [b.start, b.value]));
        const known = buckets.flatMap(b => b.value ?? []);
        return {
            label: def.title,
            chart: { label: def.title, points: buckets.map(b => ({ t: toMs(b.start), value: b.value })) },
            rest: restOf(def.title, { loading: main.loading || !starts.length, error: main.error }, known.length ? read(known.reduce((a, b) => a + b, 0) / known.length, bucket) : null),
            at: i => read(values.get(bucketStart(starts[i], bucket)), bucket),
            row: r => {
                const date = r.date ?? r.key;
                return readingText(r.date || o.dayRows ? read(byDay.get(date), "Day") : read(values.get(date), bucket));
            },
        };
    }, [def, hide, main.buckets, main.loading, main.error, daily.buckets, starts, bucket, o.dayRows]);

    return offered && { ...offered, picked: def, pick, overlay };
}
