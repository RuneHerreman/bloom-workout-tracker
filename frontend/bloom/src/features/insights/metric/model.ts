import type { ReactNode } from "react";
import type { ActivitySpan } from "../../../components/charts/ActivityRow.tsx";
import type { ChartPoint, ChartSeries } from "../../../components/charts/TimeChart.tsx";
import type { StatGroup } from "../../../components/ui/StatGrid.tsx";
import type { Bucket } from "../range.ts";
import {t} from "../../../i18n/index.ts";

/** The big numbers above a chart: the range's average and difference, or one point while you scrub. */
export interface Headline {
    label: string;
    value: string;
    unit?: string;
    /** Signed change over the range; the tone says whether that's good for this metric. */
    diff?: { label: string; value: string; tone: "good" | "bad" | "neutral" } | null;
}

export interface LegendItem {
    label: string;
    color: string;
    kind: "line" | "dot" | "reading" | "bar" | "target";
    /** One sentence on what it is. */
    note?: ReactNode;
}

export interface Fact { label: string; value: string }

/** `onOpen` makes the row a button (e.g. to edit a weigh-in). */
export interface DataRow { key: string; label: string; value: string; sub?: string; onOpen?: () => void; openLabel?: string; day?: string;
    /** The day the row is about, when its key isn't that (a session). */
    date?: string }

/** The same series with more points, for a zoomed window. */
export interface CloseUp {
    /** Points here per point of the model. */
    per: number;
    /** Shown when the window is at most this many of the model's points wide. */
    upTo: number;
    points: ChartPoint[];
    pointHeadline: MetricModel["pointHeadline"];
    /** This many missing points in a row don't break the line yet. */
    bridge: number;
    /** An axis label every so many points: the choices, smallest first. */
    tickSteps: number[];
}

/** Everything a metric page shows, built by the metric's data hook. */
export interface MetricModel {
    loading: boolean;
    error?: string | null;
    /** Nothing to chart yet: says what would fill it. */
    empty?: string | null;
    bucket: Bucket;
    /** Bucket start dates, one per point. */
    starts: string[];
    points: ChartPoint[];
    series: ChartSeries[];
    target?: number | null;
    /** Shaded range behind the chart; see TimeChart. */
    refBand?: { from: number; to: number; label: string } | null;
    invert?: boolean;
    fromZero?: boolean;
    /** What the axis counts in; see TimeChart. */
    axis?: "clock" | "weight";
    /** Privacy: the chart keeps its shape but no numbers. */
    hideValues?: boolean;
    summary: Headline;
    /** The header for one point; the page puts the date in front of it. */
    pointHeadline: (index: number) => Omit<Headline, "label"> & { label?: string };
    legend: LegendItem[];
    facts: Fact[];
    /** Named groups of stats for the Insights card; shown instead of `facts` when given. */
    factGroups?: StatGroup[];
    /** Newest first. */
    rows: DataRow[];
    /** The rows stay one per day when the graph is averaged. */
    dayRows?: boolean;
    /** Whether the summary's change beats the usual noise (#327); null or left out: no "?" next to it. */
    changeClear?: boolean | null;
    /** Set by a page that charts the inside of one day (meals, sets, readings): the day shown. */
    day?: string;
    /** X labels when the points aren't dates. */
    ticks?: { t: number; label: string }[];
    /** The day's sleep and sessions above the chart (and in the zoom strip), in the points' `t` units. */
    activities?: ActivitySpan[];
    /** Where the zoom strip opens (indexes into `points`); without, on the last quarter. */
    zoomStart?: [number, number];
    /** The zoom strip moves in steps of this many points (3 = 15 minutes of 5-minute slots). */
    zoomStep?: number;
    /** More detail as you zoom in, widest window first. */
    closeUps?: CloseUp[];
    /** What a moment is called ("06:35"; "24:00" at the end), in the points' `t` units: names where a zoomed window starts and ends. */
    moment?: (t: number) => string;
    /** One point's width on the x axis, when the points aren't dates. */
    span?: number;
}

/** A model with nothing in it yet, for the first render. */
export function loadingModel(bucket: Bucket): MetricModel {
    return {
        loading: true, bucket, starts: [], points: [], series: [],
        summary: { label: t("Average"), value: "–" }, pointHeadline: () => ({ value: "–" }), legend: [], facts: [], rows: [],
    };
}

/** "+1.2", "−0.4", "±0": a real minus sign. */
export function signed(v: number, digits = 1): string {
    const r = Number(v.toFixed(digits));
    return `${r > 0 ? "+" : r < 0 ? "−" : "±"}${Math.abs(r).toFixed(digits)}`;
}

/** The tone of a change: up is good for strength, bad for resting heart rate, either for weight (depends on the goal). */
export function toneOf(change: number, upIsGood: boolean | null): "good" | "bad" | "neutral" {
    if (upIsGood === null || Math.abs(change) < 1e-9) return "neutral";
    return (change > 0) === upIsGood ? "good" : "bad";
}
