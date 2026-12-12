import type { CSSProperties } from "react";

interface SkeletonProps {
    width?: CSSProperties["width"];
    height?: CSSProperties["height"];
    radius?: CSSProperties["borderRadius"];
    className?: string;
    style?: CSSProperties;
    /** Invisible for the first ~200 ms, so a fast load never flashes a placeholder. */
    delayed?: boolean;
}

/** Shimmering placeholder block. Purely decorative — hidden from assistive tech. */
function Skeleton({ width = "100%", height = "0.875rem", radius, className, style, delayed }: SkeletonProps) {
    const cls = ["skeleton", delayed && "skeleton-delayed", className].filter(Boolean).join(" ");
    return <span aria-hidden className={cls} style={{ width, height, borderRadius: radius, ...style }} />;
}

/** Lines of text; the last one is shorter. Each line is as tall as a line of body text. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
    return (
        <span aria-hidden className={`skeleton-text${className ? ` ${className}` : ""}`}>
            {Array.from({ length: lines }, (_, i) => (
                <Skeleton key={i} delayed height="0.75rem" width={i === lines - 1 && lines > 1 ? "60%" : "100%"} />
            ))}
        </span>
    );
}

/** A chart's box at its final height, so nothing below moves when the chart arrives. */
export function SkeletonChart({ height = "10rem", className }: { height?: CSSProperties["height"]; className?: string }) {
    return <Skeleton delayed height={height} radius="var(--radius-md)" className={className} />;
}

export default Skeleton;
