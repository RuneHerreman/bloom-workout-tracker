import { useCallback } from "react";
import { useToast } from "../../context/ToastContext.tsx";
import { answerEverydaySuggestion, getEverydaySuggestion } from "./api.ts";
import { categoryLabel } from "./inboxFilters.ts";
import {t} from "../../i18n/index.ts";

/**
 * Call it after something became everyday activity by hand: when Bloom has seen enough of the same kind, a toast asks whether
 * to always do that. × is a no, and it isn't asked again; left alone, it comes back next time. True when it asked.
 */
export function useAskEveryday(): () => Promise<boolean> {
    const { showToast } = useToast();
    return useCallback(async () => {
        const suggestion = await getEverydaySuggestion().catch(() => null);
        if (!suggestion) return false;
        showToast({
            message: t("{kind} up to {count} min: always everyday?", { kind: categoryLabel(suggestion.category), count: suggestion.maxMinutes }),
            actionLabel: t("Always"),
            duration: 12_000,
            onAction: () => answerEverydaySuggestion(suggestion, true).catch(() => showToast({ message: t("Couldn't save that. Try again.") })),
            onDismiss: () => { void answerEverydaySuggestion(suggestion, false).catch(() => null); },
        });
        return true;
    }, [showToast]);
}
