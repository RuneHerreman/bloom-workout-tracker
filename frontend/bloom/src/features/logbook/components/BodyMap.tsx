import type { MuscleSets } from "../sessionSummary.ts";
import BodyFigures, { type MuscleShape } from "../../exercises/components/BodyFigures.tsx";
import {t} from "../../../i18n/index.ts";

interface BodyMapProps {
    muscles: MuscleSets[];
    /** Muscle groups to pick out; the rest fade. */
    highlighted: string[];
    /** A muscle group was hovered (or left, with null) by a mouse, or clicked/tapped. */
    onPick: (muscle: string | null, how: "hover" | "click", e?: Event) => void;
}

/** The body, each muscle shaded by how many working sets the session gave its group. */
function BodyMap({ muscles, highlighted, onPick }: BodyMapProps) {
    const sets = new Map(muscles.map(m => [m.muscle, m.sets]));
    const max = Math.max(1, ...muscles.map(m => m.sets));

    function shape(names: string[]): MuscleShape {
        // A shape can stand for several names (Lats, Mid back): it shows their sets together,
        // and the one with the most work is what a tap picks.
        const trained = names.filter(g => sets.has(g)).sort((a, b) => sets.get(b)! - sets.get(a)!);
        const group = trained[0] ?? null;
        const n = trained.reduce((entry, g) => entry + sets.get(g)!, 0);
        // One hue, light to dark, with a floor so a single set still reads as trained.
        const strength = n ? Math.round(30 + 70 * Math.min(1, n / max)) : 0;
        return {
            title: group ? `${trained.join(" + ")}: ${(n === 1 ? t("{n} working set", { n }) : t("{n} working sets", { n }))}` : names[0] ?? "",
            className: n ? "trained" : undefined,
            active: names.some(g => highlighted.includes(g)),
            style: n ? { fill: `color-mix(in srgb, var(--sum-bar) ${strength}%, var(--bm-empty))` } : undefined,
            // Hover is for a mouse; on touch the tap below toggles instead.
            onPointerEnter: e => { if (e.pointerType === "mouse" && group) onPick(group, "hover"); },
            onPointerLeave: e => { if (e.pointerType === "mouse" && group) onPick(null, "hover"); },
            onClick: e => { if (group) onPick(group, "click", e.nativeEvent); },
        };
    }

    return <BodyFigures shape={shape} className={highlighted.length ? "has-active" : undefined} />;
}

export default BodyMap;
