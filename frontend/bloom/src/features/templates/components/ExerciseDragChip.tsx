import { GripVertical } from "../../../components/icons/index.tsx";
import "../../../assets/css/templates-shared.css";
import "../templates.css";
import {t} from "../../../i18n/index.ts";

/** What follows the pointer while reordering exercises: just the name, not the whole card. */
function ExerciseDragChip({ name, sets }: { name: string; sets: number }) {
    return (
        <div className="exercise-drag-chip">
            <GripVertical size={14} aria-hidden />
            <span className="exercise-drag-chip-name">{name}</span>
            <span className="exercise-drag-chip-meta">{(sets === 1 ? t("{sets} set", { sets }) : t("{sets} sets", { sets }))}</span>
        </div>
    );
}

export default ExerciseDragChip;
