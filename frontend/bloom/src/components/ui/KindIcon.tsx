import type { Exercise } from "../../features/exercises/api.ts";
import { Dumbbell, Jump } from "../icons/index.tsx";
import { sportIcon } from "./sportIcon.ts";
import {t} from "../../i18n/index.ts";
import "./ui.css";

export type TrainingKind = "strength" | "cardio" | "plyometric" | "mix";

const LABEL = { strength: "Strength", cardio: "Cardio", plyometric: "Plyometric", mix: "Mix" } as const;

interface KindIconProps {
    kind: TrainingKind;
    /** The exercise, or a workout's main cardio: its sport picks the icon. */
    exercise?: Pick<Exercise, "name" | "discipline"> | null;
    /** The text beside it already names the kind: no spoken name or tooltip. */
    decorative?: boolean;
}

/** What kind of training a row in a list is: green for strength, orange for cardio, half and half for a mix. */
function KindIcon({ kind, exercise, decorative }: KindIconProps) {
    const Glyph = kind === "cardio" ? sportIcon(exercise) : kind === "plyometric" ? Jump : Dumbbell;
    const name = t(LABEL[kind]);
    return (
        <span className={`ui-kind ${kind}`} {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": name, title: name })}>
            {/* eslint-disable-next-line react-hooks/static-components -- one of a fixed set, never made here */}
            <Glyph size={18} />
        </span>
    );
}

export default KindIcon;
