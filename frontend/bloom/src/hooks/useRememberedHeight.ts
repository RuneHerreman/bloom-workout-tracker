import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { readLast, writeLast } from "../utils/lastSeen.ts";

/**
 * Holds the height a block had on the last visit while it loads, for blocks whose size depends on what's in them (the
 * goals, today's workout): what comes under them is in its final place from the first frame. `height` is 0 when the
 * block turned out empty last time.
 */
export function useRememberedHeight<T extends HTMLElement>(name: string, settled: boolean, fallback = 0) {
    const ref = useRef<T>(null);
    const [height] = useState(() => readLast<number>(`height.${name}`) ?? fallback);
    // After every render once settled: the content can still change (a goal added, a wider window).
    useLayoutEffect(() => {
        if (settled) writeLast(`height.${name}`, Math.round(ref.current?.getBoundingClientRect().height ?? 0));
    });
    const style: CSSProperties | undefined = settled || !height ? undefined : { minHeight: height };
    return { ref, height, style };
}
