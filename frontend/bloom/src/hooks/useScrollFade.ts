import { useEffect, type RefObject } from "react";

/**
 * Tells the CSS on which side a sideways scroller has more (`data-more="start end"`, styled by `.tray-scroll` in ui.css),
 * so its content fades out there instead of being cut off. `content` changes when what is in it does.
 */
export function useScrollFade(ref: RefObject<HTMLElement | null>, content?: unknown): void {
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const update = () => {
            const past = el.scrollLeft, left = el.scrollWidth - el.clientWidth - past;
            // A pixel of slack: a zoomed page rounds these differently.
            el.dataset.more = [past > 1 && "start", left > 1 && "end"].filter(Boolean).join(" ");
        };
        update();
        const resized = new ResizeObserver(update);
        resized.observe(el);
        el.addEventListener("scroll", update, { passive: true });
        return () => { resized.disconnect(); el.removeEventListener("scroll", update); };
    }, [ref, content]);
}
