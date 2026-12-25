import { HeartPulse } from "../../../components/icons/index.tsx";
import { useId, useState } from "react";
import Switch from "../../../components/ui/Switch.tsx";
import { usePreferences } from "../../../context/PreferencesContext.tsx";
import type { Streams } from "../activityData.ts";
import { setHeartRateGapFill } from "../api.ts";
import {t} from "../../../i18n/index.ts";

/**
 * Where this activity's heart rate came from, when it isn't simply the file's own: borrowed from Google Health (the file
 * had none, or none worth using), or the file's own with gaps, which can be filled from the watch for this activity.
 */
function ActivityHrSource({ streams, onChange }: { streams: Streams; onChange: (streams: Streams) => void }) {
    const { preferences } = usePreferences();
    const labelId = useId();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (streams.hrSource === "GoogleHealth") {
        if (!preferences.feedback.substituteHeartRate) return null;
        return (
            <p className="activity-zones-note" data-testid="hr-source">
                <HeartPulse size={18} aria-hidden />
                <span>{t("Heart rate from Google Health: this activity's file had none worth using, so Bloom used what your watch recorded at the same time.")}</span>
            </p>
        );
    }
    if (!streams.hrHasGaps) return null;

    const filled = streams.hrFilled?.filter(Boolean).length ?? 0;
    const share = Math.round((filled / Math.max(1, streams.count)) * 100);
    const on = filled > 0;
    async function change(fill: boolean) {
        setBusy(true);
        setError(null);
        try { onChange(await setHeartRateGapFill(streams.workoutId, fill, streams.exercise)); }
        catch { setError(t("Couldn't change that. Try again.")); }
        finally { setBusy(false); }
    }
    return (
        <div className="ui-panel activity-hr-gaps" data-testid="hr-gaps">
            <HeartPulse size={18} aria-hidden />
            <p>
                <span id={labelId} className="activity-hr-gaps-title">{t("Fill heart-rate gaps")}</span>
                <span className="ui-field-hint" role={error ? "alert" : undefined}>
                    {error ?? (on
                        ? t("{share} % filled in from what your watch recorded.", { share: share < 1 ? "<1" : share })
                        : streams.hrGapFill === true
                            ? t("Your watch has nothing for these gaps (yet).")
                            : t("Your strap dropped out now and then. Fill those gaps from your watch?"))}
                </span>
            </p>
            <Switch checked={on || streams.hrGapFill === true} onChange={change} labelledBy={labelId} disabled={busy} />
        </div>
    );
}

export default ActivityHrSource;
