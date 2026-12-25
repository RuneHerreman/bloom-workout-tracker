import type { Discipline } from "../../features/exercises/api.ts";
import { Activity, Bike, Dumbbell, Run, Swim, Walk, type Icon } from "../icons/index.tsx";
import {t} from "../../i18n/index.ts";
import "./ui.css";

export type TrainingKind = "strength" | "cardio" | "plyometric" | "mix";

const DISCIPLINE_ICON: Partial<Record<Discipline, Icon>> = { Run, Ride: Bike, Swim, Walk, Hike: Walk };
const LABEL = { strength: "Strength", cardio: "Cardio", plyometric: "Plyometric", mix: "Mix" } as const;

interface KindIconProps {
    kind: TrainingKind;
    /** Which cardio it is, for the icon; cardio without one (a sport, a rower) gets the pulse. */
    discipline?: Discipline | null;
    /** The text beside it already names the kind: no spoken name or tooltip. */
    decorative?: boolean;
}

/** What kind of training a row in a list is: green for strength, orange for cardio, half and half for a mix. */
function KindIcon({ kind, discipline, decorative }: KindIconProps) {
    const Glyph = kind !== "cardio" ? Dumbbell : (discipline && DISCIPLINE_ICON[discipline]) || Activity;
    const name = t(LABEL[kind]);
    return (
        <span className={`ui-kind ${kind}`} {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": name, title: name })}>
            <Glyph size={18} />
        </span>
    );
}

export default KindIcon;
