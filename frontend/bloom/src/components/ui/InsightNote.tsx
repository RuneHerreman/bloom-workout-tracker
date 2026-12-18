import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Lightbulb, ThumbsDown, ThumbsUp, X } from "../icons/index.tsx";
import Skeleton from "../general/Skeleton.tsx";
import { useRememberedHeight } from "../../hooks/useRememberedHeight.ts";
import Button from "./Button.tsx";
import { t } from "../../i18n/index.ts";
import "./ui.css";

interface InsightNoteProps {
    /** The one sentence. */
    children: ReactNode;
    /** Muted, under it: how sure and on how many days. */
    meta?: ReactNode;
    /** Under the text: `InsightNoteLink`s on the left, `InsightThumbs` on the right. */
    actions?: ReactNode;
    /** Shows a ✕ in the top right corner. */
    onDismiss?: () => void;
    dismissLabel?: string;
    /** A save that failed, in red under the rest. */
    error?: ReactNode;
    /** Defaults to the light bulb. */
    icon?: ReactNode;
}

/** A note Bloom adds to your data (an insight): icon, one sentence, a muted line, its actions. Same card on every page. */
function InsightNote({ children, meta, actions, onDismiss, dismissLabel = t("Dismiss"), error, icon }: InsightNoteProps) {
    return (
        <div className="ui-note">
            <span className="ui-note-icon" aria-hidden>{icon ?? <Lightbulb size={16} />}</span>
            <div className="ui-note-body">
                <p className="ui-note-text">{children}</p>
                {meta && <p className="ui-note-meta">{meta}</p>}
                {actions && <div className="ui-note-actions">{actions}</div>}
                {error && <p className="ui-note-error" role="alert">{error}</p>}
            </div>
            {onDismiss && (
                <span className="ui-note-x">
                    <Button variant="ghost" size="sm" iconOnly label={dismissLabel} icon={<X aria-hidden />} onClick={onDismiss} />
                </span>
            )}
        </div>
    );
}

/** What is left of a dismissed note: one muted line and its actions (undo), on one row. */
export function InsightNoteGone({ children, actions, error }: { children: ReactNode; actions?: ReactNode; error?: ReactNode }) {
    return (
        <div className="ui-note gone" role="status">
            <p className="ui-note-meta">{children}</p>
            {actions && <div className="ui-note-actions">{actions}</div>}
            {error && <p className="ui-note-error" role="alert">{error}</p>}
        </div>
    );
}

/** A text action in a note ("How do we know?", "Undo"). */
export function InsightNoteLink({ className, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
    return <button type={type} className={["ui-note-link", className].filter(Boolean).join(" ")} {...rest} />;
}

/** Useful or not: two toggles, tapping the picked one again clears it. */
export function InsightThumbs({ value, onChange }: { value: boolean | null; onChange: (value: boolean | null) => void }) {
    return (
        <span className="ui-note-thumbs" role="group" aria-label={t("Is this useful?")}>
            <Button variant="ghost" size="sm" iconOnly label={t("Useful")} icon={<ThumbsUp aria-hidden />} aria-pressed={value === true}
                onClick={() => onChange(value === true ? null : true)} />
            <Button variant="ghost" size="sm" iconOnly label={t("Not useful")} icon={<ThumbsDown aria-hidden />} aria-pressed={value === false}
                onClick={() => onChange(value === false ? null : false)} />
        </span>
    );
}

interface InsightReachProps {
    /** Muted, the card's one line. */
    title: ReactNode;
    /** A short list under it. */
    items?: ReactNode[];
    /** Names it as a region of its own. */
    label?: string;
    /** Defaults to the light bulb. */
    icon?: ReactNode;
}

/** A note without a finding: what could have shown up, or how many days are still needed. The same card as `InsightNote`, shorter. */
export function InsightReach({ title, items, label, icon }: InsightReachProps) {
    const inner = (
        <>
            <span className="ui-note-icon" aria-hidden>{icon ?? <Lightbulb size={16} />}</span>
            <div className="ui-note-body">
                <p className="ui-note-meta">{title}</p>
                {items && items.length > 0 && <ul className="ui-note-list">{items.map((item, n) => <li key={n}>{item}</li>)}</ul>}
            </div>
        </>
    );
    return label ? <section className="ui-note quiet" aria-label={label}>{inner}</section> : <div className="ui-note quiet">{inner}</div>;
}

interface InsightStackProps {
    /** The page it is on: while loading it keeps the height it had there last time, so nothing moves. */
    name: string;
    loading: boolean;
    /** Nothing to show: no block at all. */
    empty: boolean;
    label: string;
    children: ReactNode;
}

/**
 * A page's notes in one block. Put it last on the page: loading, it holds last visit's height (nothing when there was
 * nothing), so what it shows never pushes anything.
 */
export function InsightStack({ name, loading, empty, label, children }: InsightStackProps) {
    const { ref, height } = useRememberedHeight<HTMLElement>(`insights.${name}`, !loading);
    if (loading) return height > 0 ? <Skeleton height={height} radius="var(--radius-lg)" /> : null;
    if (empty) return null;
    return <section ref={ref} className="ui-notes" aria-label={label}>{children}</section>;
}

export default InsightNote;
