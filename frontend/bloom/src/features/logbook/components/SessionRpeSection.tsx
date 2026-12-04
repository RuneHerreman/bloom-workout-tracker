import { useId } from "react";
import SessionRpePicker from "./SessionRpePicker.tsx";

interface SessionRpeSectionProps {
    value: number | null;
    /** Right after saving a session: asks, and offers Skip. Otherwise it's the editable rating. */
    prompt: boolean;
    onRate: (value: number | null) => void;
    /** The prompt has been answered or skipped. */
    onDone: () => void;
}

/**
 * Session RPE (Foster's CR-10), under the session summary.
 * Foster's protocol asks about 30 minutes after the session, so the rating isn't coloured by its last, hardest
 * minutes; Bloom asks as soon as the session is saved. (Deviation to be documented on /methods.)
 */
function SessionRpeSection({ value, prompt, onRate, onDone }: SessionRpeSectionProps) {
    const headingId = useId();
    return (
        <section className="rpe-card" aria-labelledby={headingId}>
            <div className="rpe-head">
                <div>
                    <h2 id={headingId} className="rpe-title">{prompt ? "How hard was that session?" : "Session effort (RPE)"}</h2>
                    {prompt && <p className="rpe-sub">Rate the whole session, 0 to 10. You can change it later.</p>}
                </div>
                {prompt
                    ? <button type="button" className="link-btn" onClick={onDone}>Skip</button>
                    : value !== null && <button type="button" className="link-btn" onClick={() => onRate(null)}>Clear</button>}
            </div>
            <SessionRpePicker
                labelledBy={headingId}
                value={value}
                onChange={n => { onRate(n); if (prompt) onDone(); }}
            />
        </section>
    );
}

export default SessionRpeSection;
