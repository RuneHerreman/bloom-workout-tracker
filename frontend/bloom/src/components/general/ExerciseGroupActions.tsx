import Button from "./ButtonComponent.tsx";
import { Link2, Unlink } from "lucide-react";

interface ExerciseGroupActionsProps {
    /** This exercise is part of a superset or circuit. */
    grouped: boolean;
    /** There is an exercise below that this one can be linked with. */
    canLinkNext: boolean;
    onLinkNext: () => void;
    onUnlink: () => void;
}

/** Footer buttons of an exercise card: link it with the next exercise, or make it a normal exercise again. */
function ExerciseGroupActions({ grouped, canLinkNext, onLinkNext, onUnlink }: ExerciseGroupActionsProps) {
    return (
        <>
            {canLinkNext && (
                <Button text={grouped ? "Link next" : "Superset with next"} style="modern" icon={<Link2 size={14} />} onClick={onLinkNext} />
            )}
            {grouped && <Button text="Unlink" style="modern" icon={<Unlink size={14} />} onClick={onUnlink} />}
        </>
    );
}

export default ExerciseGroupActions;
