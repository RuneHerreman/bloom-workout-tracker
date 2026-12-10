import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { applyPatch, getPreferences, updatePreferences } from "../features/settings/api.ts";
import { DEFAULT_PREFERENCES } from "../features/settings/defaults.ts";
import type { Preferences, PreferencesPatch } from "../features/settings/types.ts";

interface PreferencesContextType {
    preferences: Preferences;
    /** False until the user's own settings arrived; until then the defaults apply. */
    loaded: boolean;
    /** Saves `patch` (optimistically); rejects and rolls back when the server refuses. */
    update: (patch: PreferencesPatch) => Promise<void>;
}

const PreferencesContext = createContext<PreferencesContextType | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
    const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        let alive = true;
        getPreferences()
            .then(p => { if (alive) { setPreferences(p); setLoaded(true); } })
            .catch(() => { /* keep the defaults; the next page load tries again */ });
        return () => { alive = false; };
    }, []);

    const update = useCallback(async (patch: PreferencesPatch) => {
        let before: Preferences = DEFAULT_PREFERENCES;
        setPreferences(prev => { before = prev; return applyPatch(prev, patch); });
        try {
            setPreferences(await updatePreferences(patch));
        } catch (e) {
            setPreferences(before);
            throw e;
        }
    }, []);

    const value = useMemo(() => ({ preferences, loaded, update }), [preferences, loaded, update]);
    return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePreferences(): PreferencesContextType {
    const context = useContext(PreferencesContext);
    if (!context) throw new Error("usePreferences must be used within PreferencesProvider");
    return context;
}

export type Module = keyof Preferences["modules"];

/** Whether a module (a whole feature) is turned on. */
// eslint-disable-next-line react-refresh/only-export-components
export function useFeature(module: Module): boolean {
    return usePreferences().preferences.modules[module];
}
