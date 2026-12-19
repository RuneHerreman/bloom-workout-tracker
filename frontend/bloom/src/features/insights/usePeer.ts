import { usePreferences } from "../../context/PreferencesContext.tsx";
import { ageOn, typicalRange, type NormMetric, type NormSex } from "../../utils/norms.ts";
import { getMe, peekMe } from "../auth/api.ts";
import { useLoad } from "./metric/useLoad.ts";

/** Sex and age for the comparison, or null when it's switched off or your profile can't place you in a table. */
export function usePeerProfile(): { sex: NormSex; age: number } | null {
    const on = usePreferences().preferences.feedback.peerComparison;
    const { data } = useLoad(on ? "peer-profile" : null, getMe, peekMe);
    if (!on || !data?.sex || !data.birthDate) return null;
    const age = ageOn(data.birthDate);
    return age == null ? null : { sex: data.sex, age };
}

/** The shaded range for a chart, or null. */
export function usePeerBand(metric: NormMetric, label: string): { from: number; to: number; label: string } | null {
    const peer = usePeerProfile();
    const range = peer && typicalRange(metric, peer.sex, peer.age);
    return range ? { ...range, label } : null;
}
