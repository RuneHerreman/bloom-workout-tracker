import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import PageHeader, { type PageHeaderProps } from "../../components/ui/PageHeader.tsx";
import Select from "../../components/ui/Select.tsx";
import { useBelow } from "../../hooks/useBelow.ts";
import "./docs.css";
import {t} from "../../i18n/index.ts";

/** [id of the `<section>`, its name in the table of contents] */
export type DocsSection = readonly [id: string, label: string];

/** The element that scrolls the page: the app's main area, or the window as a fallback. */
function scrollerOf(el: Element | null): HTMLElement {
    for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
        const y = getComputedStyle(p).overflowY;
        if ((y === "auto" || y === "scroll") && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement as HTMLElement;
}

const OFFSET = 16; // gap left above a section heading after jumping to it

/** Holds the highlight on a clicked section for a moment, while the smooth scroll travels past others. */
function lockFor(ref: { current: number }, ms: number) {
    ref.current = performance.now() + ms;
}

/** Scrolls the page so an element sits just below the top (`first`: the very top of the page). */
function scrollToSection(root: Element | null, id: string, first: boolean, smooth: boolean) {
    const scroller = scrollerOf(root);
    const el = document.getElementById(id);
    if (!el) return;
    const viewTop = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
    const top = first ? 0 : scroller.scrollTop + el.getBoundingClientRect().top - viewTop - OFFSET;
    scroller.scrollTo({ top, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
}

interface DocsPageProps extends Pick<PageHeaderProps, "title" | "subtitle" | "back" | "actions"> {
    sections: readonly DocsSection[];
    /** A `<section id>` per entry of `sections`. */
    children: ReactNode;
}

/** A reference page: an article with its sections listed beside it, or in a dropdown that stays on top on smaller screens. */
function DocsPage({ sections, children, ...header }: DocsPageProps) {
    const narrow = useBelow("lg");
    const { hash } = useLocation();
    const [active, setActive] = useState<string>(sections[0][0]);
    const rootRef = useRef<HTMLDivElement>(null);
    // After a click the clicked section stays highlighted while the smooth scroll travels.
    const lockedUntil = useRef(0);
    const ids = sections.map(([id]) => id).join(" ");

    // Highlight the section being read: the last one whose heading is near the top of the view.
    useEffect(() => {
        const all = ids.split(" ");
        const scroller = scrollerOf(rootRef.current);
        const target: HTMLElement | Window = scroller === document.scrollingElement ? window : scroller;
        const update = () => {
            if (performance.now() < lockedUntil.current) return;
            const top = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
            let current = all[0];
            for (const id of all) {
                const el = document.getElementById(id);
                if (el && el.getBoundingClientRect().top <= top + 120) current = id;
            }
            // At the very bottom the last sections can't reach the line; pick the last one.
            if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) current = all[all.length - 1];
            setActive(current);
        };
        update();
        target.addEventListener("scroll", update, { passive: true });
        return () => target.removeEventListener("scroll", update);
    }, [ids]);

    // A #link (to a section, or to a heading inside one) lands there once the page has laid out; the router doesn't scroll to it.
    useEffect(() => {
        const id = hash.slice(1);
        if (!id) return;
        const frame = requestAnimationFrame(() => scrollToSection(rootRef.current, id, false, false));
        return () => cancelAnimationFrame(frame);
    }, [hash, ids]);

    function jumpTo(id: string) {
        lockFor(lockedUntil, 900);
        scrollToSection(rootRef.current, id, id === sections[0][0], true);
        setActive(id);
        // Keep the link shareable without adding a history entry per click (Back should leave the page).
        history.replaceState(history.state, "", `#${id}`);
    }

    return (
        <div className="docs" ref={rootRef}>
            <PageHeader {...header} />
            <div className="page-body docs-body">
                {narrow ? (
                    <div className="docs-jump">
                        <Select aria-label={t("Section")} value={active} onChange={jumpTo} options={sections.map(([value, label]) => ({ value, label }))} />
                    </div>
                ) : (
                    <nav className="docs-toc" aria-label={t("On this page")}>
                        {sections.map(([id, label]) => (
                            <a
                                key={id}
                                href={`#${id}`}
                                className={`nav-item${active === id ? " active" : ""}`}
                                aria-current={active === id ? "location" : undefined}
                                onClick={e => { e.preventDefault(); jumpTo(id); }}
                            >
                                <span className="ui-label">{label}</span>
                            </a>
                        ))}
                    </nav>
                )}
                <article className="docs-article">{children}</article>
            </div>
        </div>
    );
}

export default DocsPage;
