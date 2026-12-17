import Overlay from "../../../components/general/OverlayComponent.tsx";
import type { Exercise } from "../../exercises/api.ts";
import ExerciseLibrary from "./ExerciseLibrary.tsx";
import {t} from "../../../i18n/index.ts";

interface AddExerciseDialogProps {
    exercises: Exercise[];
    onSelect: (exercise: Exercise) => void;
    onSaved?: (exercise: Exercise) => void;
    onClose: () => void;
}

/** The add-exercise popup of a log and of a template: like add-food, a round close button, pill search and card rows; a bottom sheet on phones. */
function AddExerciseDialog({ exercises, onSelect, onSaved, onClose }: AddExerciseDialogProps) {
    return (
        <Overlay title={t("Add exercise")} panelClassName="overlay-panel-fixed exercise-sheet" onClose={onClose}>
            <ExerciseLibrary exercises={exercises} onSelect={onSelect} onSaved={onSaved} />
        </Overlay>
    );
}

export default AddExerciseDialog;
