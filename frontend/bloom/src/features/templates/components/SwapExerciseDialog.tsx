import { useMemo, useState } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import Chip from "../../../components/ui/Chip.tsx";
import type { Exercise } from "../../exercises/api.ts";
import { similarExercises } from "../../exercises/similar.ts";
import { useLoggedExerciseUsage } from "../hooks/useLoggedExerciseUsage.ts";
import { useOnlineStatus } from "../../../hooks/useOnlineStatus.ts";
import ExerciseLibrary from "./ExerciseLibrary.tsx";
import { localToday } from "../../body/api.ts";
import { useInjuries } from "../../injuries/api.ts";
import { notAsSwap } from "../../injuries/injuries.ts";
import {t} from "../../../i18n/index.ts";

interface SwapExerciseDialogProps {
    current: Exercise;
    exercises: Exercise[];
    /** Exercises already in the session or template: not offered again. */
    present: string[];
    /** A session from a template: offer to change the template too. */
    canKeep?: boolean;
    onSelect: (exercise: Exercise, alsoTemplate: boolean) => void;
    onSaved?: (exercise: Exercise) => void;
    onClose: () => void;
}

/** Swap one exercise for a similar one: the closest first, then the whole library to search. */
function SwapExerciseDialog({ current, exercises, present, canKeep, onSelect, onSaved, onClose }: SwapExerciseDialogProps) {
    const usage = useLoggedExerciseUsage();
    const online = useOnlineStatus();
    const [keep, setKeep] = useState(false);
    const others = useMemo(() => {
        const taken = new Set(present);
        return exercises.filter(e => e.id !== current.id && !taken.has(e.id));
    }, [exercises, present, current.id]);
    // Not one an injury rules out too; searching still finds every exercise.
    const injuries = useInjuries();
    const similar = useMemo(() => similarExercises(current, others, notAsSwap(injuries, localToday()), usage.counts), [current, others, usage, injuries]);

    return (
        <Overlay title={t("Swap {name}", { name: current.name })} panelClassName="overlay-panel-fixed exercise-sheet" onClose={onClose}>
            {canKeep && (
                <div className="exercise-swap-scope" role="group" aria-label={t("Where to swap")}>
                    <Chip selected={!keep || !online} onClick={() => setKeep(false)}>{t("Just today")}</Chip>
                    <Chip selected={keep && online} disabled={!online} onClick={() => setKeep(true)}>{t("Also in the template")}</Chip>
                    {!online && <p className="ui-field-hint">{t("Changing the template needs a connection.")}</p>}
                </div>
            )}
            <ExerciseLibrary exercises={others} suggested={similar} onSaved={onSaved} onSelect={e => onSelect(e, keep && online)} />
        </Overlay>
    );
}

export default SwapExerciseDialog;
