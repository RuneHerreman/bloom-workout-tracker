import "../goals.css";

/** How far along; the number is in the text next to it. */
function GoalBar({ done, reached = false }: { done: number; reached?: boolean }) {
    return (
        <span className={`goal-bar${reached ? " reached" : ""}`} aria-hidden>
            <span style={{ width: `${Math.round(done * 100)}%` }} />
        </span>
    );
}

export default GoalBar;
