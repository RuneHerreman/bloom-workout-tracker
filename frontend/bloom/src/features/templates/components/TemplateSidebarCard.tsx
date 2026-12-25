import KindIcon, { type TrainingKind } from "../../../components/ui/KindIcon.tsx";
import type { Exercise } from "../../exercises/api.ts";
import type { WorkoutTemplate } from "../api.ts";
import {t} from "../../../i18n/index.ts";

interface TemplateSidebarCardProps {
    template: WorkoutTemplate;
    kind: TrainingKind;
    /** Its main cardio exercise, for the icon. */
    cardio: Exercise | null;
    isActive: boolean;
    onSelect: () => void;
}

function TemplateSidebarCard({ template, kind, cardio, isActive, onSelect }: TemplateSidebarCardProps) {
    const exerciseCount = template.exercises.length;
    const setCount = template.exercises.reduce((n, ex) => n + ex.sets.length, 0);

    return (
        <div className={`sidebar-card${isActive ? " active" : ""}`} onClick={onSelect}>
            <KindIcon kind={kind} exercise={cardio} />
            <p className="sidebar-card-name">{template.name}</p>
            <span className="sidebar-card-meta">
                {(setCount === 1 ? t("{exerciseCount} ex · {setCount} set", { exerciseCount, setCount }) : t("{exerciseCount} ex · {setCount} sets", { exerciseCount, setCount }))}
            </span>
        </div>
    );
}

export default TemplateSidebarCard;
