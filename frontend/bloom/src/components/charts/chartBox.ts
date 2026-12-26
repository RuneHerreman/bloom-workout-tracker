import { useLayoutEffect, useState, type CSSProperties, type RefObject } from "react";
import { useRootScale } from "../../hooks/useRootScale.ts";

/** A chart's own unit (1/16 rem) as a CSS length, for what sits around or over its drawing. */
export const rem = (units: number) => `${units / 16}rem`;

/**
 * The width a chart can draw in, in sixteenths of a rem, so its padding, bars and dots grow with the text on a big
 * screen. `scale` turns a pointer's pixels into the same units.
 */
export function useChartBox(ref: RefObject<HTMLElement | null>): { width: number; scale: number } {
    const [px, setPx] = useState(0);
    const scale = useRootScale();
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setPx(e.contentRect.width));
        ro.observe(el);
        setPx(el.getBoundingClientRect().width);
        return () => ro.disconnect();
    }, [ref]);
    return { width: Math.floor(px / scale), scale };
}

/** Props of a chart's `<svg>`: drawn in the units above. Its text is inside the drawing, so it isn't scaled a second time. */
export const chartFrame = (width: number, height: number, scale: number) => ({
    viewBox: `0 0 ${width} ${height}`,
    style: { width: rem(width), height: rem(height), "--text-2xs": `${0.6875 / scale}rem` } as CSSProperties,
});
