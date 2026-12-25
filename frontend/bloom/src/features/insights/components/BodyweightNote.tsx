import { useState } from "react";
import { X } from "../../../components/icons/index.tsx";
import { searchExercises } from "../../exercises/api.ts";
import { useLoad } from "../metric/useLoad.ts";
import {t} from "../../../i18n/index.ts";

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
        <div className="ui-panel bodyweight-note" role="note">
            <p>
                {t("These figures now count")}{" "}{share === 1 ? t("your body weight") : t("{value}% of your body weight", { value: Math.round(share * 100) })}{" "}{t("on that day, plus the weight you added or minus the assistance. Your estimates, records and volume moved because of it; what you logged didn't change.")}
            </p>
            <button type="button" onClick={close} aria-label={t("Hide this note")}><X size={14} aria-hidden /></button>
        </div>
    );
}

export default BodyweightNote;
