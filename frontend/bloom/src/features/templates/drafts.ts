import type { WorkoutTemplate } from "./api.ts";
import { deviceOwner } from "../../offline/owner.ts";

// A new template lives only in this browser until it is saved, like a new log (logbook/drafts.ts), so an abandoned
// "New template" never leaves an "Untitled template" on the server. Kept in localStorage across refreshes, per account.

export const TEMPLATE_DRAFT_ID = "template-draft";
const STORAGE_KEY = "bloom.templateDraft";

export const isTemplateDraft = (id: string | null | undefined) => id === TEMPLATE_DRAFT_ID;

export function newTemplateDraft(): WorkoutTemplate {
    return { id: TEMPLATE_DRAFT_ID, userId: "", name: "", exercises: [] };
}

export function loadTemplateDraft(): WorkoutTemplate | null {
    try {
        const raw = localStorage.getItem(deviceOwner.key(STORAGE_KEY));
        if (!raw) return null;
        const parsed = JSON.parse(raw) as WorkoutTemplate;
        return parsed && Array.isArray(parsed.exercises) ? { ...parsed, id: TEMPLATE_DRAFT_ID } : null;
    } catch {
        return null;
    }
}

export function saveTemplateDraft(draft: WorkoutTemplate): void {
    try { localStorage.setItem(deviceOwner.key(STORAGE_KEY), JSON.stringify(draft)); } catch { /* private mode: it lives in memory only */ }
}

export function clearTemplateDraft(): void {
    try { localStorage.removeItem(deviceOwner.key(STORAGE_KEY)); } catch { /* private mode */ }
}
