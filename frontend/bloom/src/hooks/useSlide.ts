import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Children marked `data-slide="<key>"` slide to their new place when a render moves them, instead of jumping there.
 * The container is their offset parent (`position: relative`). Does nothing with reduced motion.
 */
export function useSlide(container: RefObject<HTMLElement | null>) {
    const places = useRef(new Map<string, [number, number]>());
    useLayoutEffect(() => {
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const now = new Map<string, [number, number]>();
        container.current?.querySelectorAll<HTMLElement>("[data-slide]").forEach(el => {
            const key = el.dataset.slide!, was = places.current.get(key);
            now.set(key, [el.offsetLeft, el.offsetTop]);
            if (still || !was) return;
            const dx = was[0] - el.offsetLeft, dy = was[1] - el.offsetTop;
            if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 200, easing: "ease-out" });
        });
        places.current = now;
    });
}
