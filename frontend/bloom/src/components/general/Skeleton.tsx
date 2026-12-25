import type { CSSProperties } from "react";

interface SkeletonProps {
    width?: CSSProperties["width"];
    height?: CSSProperties["height"];
    radius?: CSSProperties["borderRadius"];
    className?: string;
    style?: CSSProperties;
}

/** Shimmering placeholder block. Purely decorative — hidden from assistive tech. */
function Skeleton({ width = "100%", height = "0.875rem", radius, className, style }: SkeletonProps) {
    const cls = ["skeleton", className].filter(Boolean).join(" ");
    return <span aria-hidden className={cls} style={{ width, height, borderRadius: radius, ...style }} />;
}

/** Lines of text; the last one is shorter. Each line is as tall as a line of body text. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
    return (
        <span aria-hidden className={`skeleton-text${className ? ` ${className}` : ""}`}>
            {Array.from({ length: lines }, (_, i) => (
                <Skeleton key={i} height="0.75rem" width={i === lines - 1 && lines > 1 ? "60%" : "100%"} />
            ))}
        </span>
    );
}

/** A chart's box at its final height, so nothing below moves when the chart arrives. */
export function SkeletonChart({ height = "10rem", className }: { height?: CSSProperties["height"]; className?: string }) {
    return <Skeleton height={height} radius="var(--radius-md)" className={className} />;
}

/** A list on its way: one block per row or card, never one per word. */
export function SkeletonRows({ count, height, gap = "0.5rem", label }: { count: number; height: CSSProperties["height"]; gap?: string; label?: string }) {
    return (
        <div className="skeleton-rows" style={{ gap }} role={label ? "status" : undefined} aria-label={label}>
            {Array.from({ length: count }, (_, i) => <Skeleton key={i} height={height} radius="var(--radius-lg)" />)}
        </div>
    );
}

export default Skeleton;
