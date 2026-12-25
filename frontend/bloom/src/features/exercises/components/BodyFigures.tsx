import type { CSSProperties, PointerEvent, MouseEvent } from "react";
import { BODY_BACK, BODY_FRONT, BODY_OUTLINE } from "../bodyMapPaths.ts";
import { musclesOfShape, type BodySide } from "../bodyMuscles.ts";
import "../body-map.css";
import {t} from "../../../i18n/index.ts";

/** Body, not muscle: drawn plain and never highlighted. */
const NEUTRAL = new Set(["head", "hair", "neck", "hands", "feet", "knees", "ankles", "tibialis"]);

const VIEWS = {
    front: { parts: BODY_FRONT, outline: BODY_OUTLINE.front, viewBox: "0 0 724 1448", label: t("Front") },
    back: { parts: BODY_BACK, outline: BODY_OUTLINE.back, viewBox: "724 0 724 1448", label: t("Back") },
} as const;

/** How one drawn muscle looks and what it does. */
export interface MuscleShape {
    title: string;
    className?: string;
    style?: CSSProperties;
    /** Drawn last, so it can grow over its neighbours. */
    active?: boolean;
    onClick?: (e: MouseEvent) => void;
    onPointerEnter?: (e: PointerEvent) => void;
    onPointerLeave?: (e: PointerEvent) => void;
}

interface BodyFiguresProps {
    /** `names`: the muscles the shape stands for, the finest first, its area last. */
    shape: (names: string[]) => MuscleShape;
    className?: string;
    /** The same choice is there as text: screen readers skip the drawing. */
    decorative?: boolean;
}

/**
 * Front-and-back anatomy; whoever uses it decides how each muscle looks. The drawing is
 * react-muscle-highlighter's (see bodyMapPaths.ts).
 */
function BodyFigures({ shape, className, decorative }: BodyFiguresProps) {
    return (
        <div className={`body-map${className ? ` ${className}` : ""}`} aria-hidden={decorative || undefined}>
            {(["front", "back"] as const satisfies BodySide[]).map(side => {
                const v = VIEWS[side];
                const muscles = v.parts.filter(p => !NEUTRAL.has(p.slug)).map(p => ({ p, look: shape(musclesOfShape(p.slug, side)) }));
                return (
                    <figure key={side} className="bm-figure">
                        <svg viewBox={v.viewBox} role="img" aria-label={t("{label} of the body", { label: v.label })}>
                            {v.parts.filter(p => NEUTRAL.has(p.slug)).map(p => (
                                <g key={p.slug} className={p.slug === "hair" ? "bm-hair" : "bm-body"}>{p.paths.map((d, i) => <path key={i} d={d} />)}</g>
                            ))}
                            {muscles.sort((a, b) => Number(!!a.look.active) - Number(!!b.look.active)).map(({ p, look: { title, className: cls, active, ...rest } }) => (
                                <g key={p.slug} className={`bm-muscle${cls ? ` ${cls}` : ""}${active ? " active" : ""}`} {...rest}>
                                    <title>{title || p.slug}</title>
                                    {p.paths.map((d, i) => <path key={i} d={d} />)}
                                </g>
                            ))}
                            <path className="bm-outline" d={v.outline} />
                        </svg>
                        <figcaption>{v.label}</figcaption>
                    </figure>
                );
            })}
        </div>
    );
}

export default BodyFigures;
