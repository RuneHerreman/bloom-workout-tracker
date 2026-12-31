import type { LoggedExercise, LoggedWorkout, SessionAdvice } from "./api.ts";
import { deviceOwner } from "../../offline/owner.ts";

// A new log lives only in this browser until the user saves it, so abandoned
// sessions never create "Untitled Log" rows on the server. It is kept in
// localStorage so a refresh or a detour to another page doesn't lose it, per account (offline/owner.ts).

export const DRAFT_ID = "draft";
const STORAGE_KEY = "bloom.logDraft";
// Whether the draft was started from a template: decides if the session RPE prompt shows (setting "template sessions only").
const FROM_TEMPLATE_KEY = "bloom.logDraftFromTemplate";

export function isDraftId(id: string | null | undefined): boolean {
    return id === DRAFT_ID;
}

export function createDraft(name: string, exercises: LoggedExercise[], advice: SessionAdvice | null = null, templateId?: string): LoggedWorkout {
    // Pressing Start is when the session starts.
    const startedAt = new Date().toISOString();
    return {
        id: DRAFT_ID,
        userId: "",
        loggedAt: startedAt,
        startedAt,
        name,
        note: null,
        exercises,
        advice,
        templateId,
    };
}

export function loadDraft(): LoggedWorkout | null {
    try {
        const raw = localStorage.getItem(deviceOwner.key(STORAGE_KEY));
        if (!raw) return null;
        const parsed = JSON.parse(raw) as LoggedWorkout;
        return parsed && Array.isArray(parsed.exercises) ? { ...parsed, id: DRAFT_ID } : null;
    } catch {
        return null;
    }
}

export function loadDraftFromTemplate(): boolean {
    try { return localStorage.getItem(deviceOwner.key(FROM_TEMPLATE_KEY)) === "1"; } catch { return false; }
}

export function saveDraftFromTemplate(fromTemplate: boolean): void {
    try {
        if (fromTemplate) localStorage.setItem(deviceOwner.key(FROM_TEMPLATE_KEY), "1");
        else localStorage.removeItem(deviceOwner.key(FROM_TEMPLATE_KEY));
    } catch { /* private mode: the flag lives in memory */ }
}

export function saveDraft(draft: LoggedWorkout | null): void {
    try {
        if (draft) localStorage.setItem(deviceOwner.key(STORAGE_KEY), JSON.stringify(draft));
        else { localStorage.removeItem(deviceOwner.key(STORAGE_KEY)); localStorage.removeItem(deviceOwner.key(FROM_TEMPLATE_KEY)); }
    } catch {
        // Storage full or blocked (private mode): the draft still lives in memory.
    }
}
