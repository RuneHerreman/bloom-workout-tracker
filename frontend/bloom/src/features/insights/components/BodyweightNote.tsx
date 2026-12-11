import { useState } from "react";
import { X } from "lucide-react";
import { searchExercises } from "../../exercises/api.ts";
import { useLoad } from "../metric/useLoad.ts";

const SEEN_KEY = "bloom.bodyweight-note-seen";

const seen = () => {
    try { return localStorage.getItem(SEEN_KEY) === "1"; } catch { return false; }
};

/** Says once why a bodyweight exercise's figures moved: they now count body weight. */
function BodyweightNote({ exerciseId }: { exerciseId: string | null }) {
    const [closed, setClosed] = useState(seen);
    const { data } = useLoad(closed || !exerciseId ? null : "bodyweight-note", () => searchExercises());
    const share = data?.find(e => e.id === exerciseId)?.bodyweightShare;
    if (closed || !share) return null;

    function close() {
        setClosed(true);
        try { localStorage.setItem(SEEN_KEY, "1"); } catch { /* private mode: it shows again */ }
    }

    return (
        <div className="bodyweight-note" role="note">
            <p>
                These figures now count {share === 1 ? "your body weight" : `${Math.round(share * 100)}% of your body weight`} on that day, plus the
                weight you added or minus the assistance. Your estimates, records and volume moved because of it; what you logged didn't change.
            </p>
            <button type="button" onClick={close} aria-label="Hide this note"><X size={14} aria-hidden /></button>
        </div>
    );
}

export default BodyweightNote;
