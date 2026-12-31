import { useCallback, useRef, useState } from "react";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { t } from "../../i18n/index.ts";
import type { Layout } from "./arrange.ts";

/**
 * Editing the dashboard: every change shows at once and saves in the background, one after the other, so a slow answer
 * never puts a card back where it was. One that can't be saved goes back, with a message.
 */
export function useArrange() {
    const { preferences: { dashboard }, update } = usePreferences();
    const { showToast } = useToast();
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState<Layout | null>(null);
    const saving = useRef(Promise.resolve());

    const change = useCallback((next: Layout) => {
        const { hiddenCards, pinnedCards, cardOrder } = next;
        setDraft(next);
        const last = saving.current = saving.current
            .then(() => update({ dashboard: { hiddenCards, pinnedCards, cardOrder } }))
            .catch(() => showToast({ message: t("Couldn't save that change. Try again.") }))
            .then(() => { if (saving.current === last) setDraft(null); });
    }, [update, showToast]);

    return { layout: draft ?? dashboard, editing, setEditing, change };
}
