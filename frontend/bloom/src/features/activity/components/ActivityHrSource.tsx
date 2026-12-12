import { HeartPulse } from "lucide-react";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import type { Streams } from "../activityData.ts";

/** Says when the heart rate on this activity was borrowed from Google Health instead of recorded in its file. */
function ActivityHrSource({ streams }: { streams: Streams }) {
    const { preferences } = usePreferences();
    if (streams.hrSource !== "GoogleHealth" || !preferences.feedback.substituteHeartRate) return null;
    return (
        <p className="activity-zones-note" data-testid="hr-source">
            <HeartPulse size={18} aria-hidden />
            <span>Heart rate from Google Health: this activity's file had none, so Bloom used what your watch recorded at the same time.</span>
        </p>
    );
}

export default ActivityHrSource;
