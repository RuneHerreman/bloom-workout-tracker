import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { BUCKETS_FOR, defaultBucket, RANGES, type Bucket, type RangeKey } from "../range.ts";
import type { MetricDef } from "../metrics.ts";

/** The averagings a metric offers for a range (expenditure is weekly by nature, so never daily). */
export function bucketsFor(def: MetricDef, range: RangeKey): Bucket[] {
    const all = [...BUCKETS_FOR[range]];
    if (!def.buckets) return all;
    const both = all.filter(b => def.buckets!.includes(b));
    return both.length ? both : [def.buckets[0]];
}

/** The range a metric's page shows: the one in the URL, else the metric's own first view. */
export function rangeOf(def: MetricDef, params: URLSearchParams): RangeKey {
    const asked = params.get("range") as RangeKey | null;
    return asked && RANGES.includes(asked) ? asked : def.defaultRange;
}

/**
 * Range and averaging live in the URL (?range=6M&avg=Week), so Back and a shared link keep them. Without them the page
 * opens on the metric's own default; nothing is remembered between visits.
 */
export function useRange(def: MetricDef) {
    const [params, setParams] = useSearchParams();
    const range = rangeOf(def, params);
    const buckets = bucketsFor(def, range);
    const askedBucket = params.get("avg") as Bucket | null;
    const preferred = defaultBucket(range, def.daily);
    const bucket: Bucket = askedBucket && buckets.includes(askedBucket) ? askedBucket : buckets.includes(preferred) ? preferred : buckets[0];

    const setRange = useCallback((r: RangeKey) => setParams(p => {
        const next = new URLSearchParams(p);
        next.set("range", r);
        next.delete("avg");
        next.delete("day");
        next.delete("end");
        return next;
    }, { replace: true }), [setParams]);
    const setBucket = useCallback((b: Bucket) => setParams(p => {
        const next = new URLSearchParams(p);
        next.set("avg", b);
        return next;
    }, { replace: true }), [setParams]);

    const day = range === "1D" && /^\d{4}-\d{2}-\d{2}$/.test(params.get("day") ?? "") ? params.get("day") : null;
    /** Open one day in the 1D view. */
    const setDay = useCallback((d: string) => setParams(p => {
        const next = new URLSearchParams(p);
        next.set("range", "1D");
        next.set("day", d);
        next.delete("avg");
        return next;
    }, { replace: true }), [setParams]);

    /** W, M, 3M, Y: a window that ends before today (?end=yyyy-MM-dd), stepped through with the period arrows. */
    const end = range !== "1D" && range !== "All" && /^\d{4}-\d{2}-\d{2}$/.test(params.get("end") ?? "") ? params.get("end") : null;
    /** Show the window ending on `e`; null = ending today. */
    const setEnd = useCallback((e: string | null) => setParams(p => {
        const next = new URLSearchParams(p);
        if (e) next.set("end", e); else next.delete("end");
        return next;
    }, { replace: true }), [setParams]);

    return { range, bucket, buckets, day, end, setRange, setBucket, setDay, setEnd };
}
