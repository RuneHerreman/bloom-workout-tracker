import type { Session, Step } from "./api.ts";

/** One step as the guide walks it: which repeat of its block it is in. */
export interface GuideStep { step: Step; rep: number; reps: number }

export const flatten = (session: Pick<Session, "blocks">): GuideStep[] =>
    session.blocks.flatMap(b => Array.from({ length: b.repeats }, (_, rep) => b.steps.map(step => ({ step, rep: rep + 1, reps: b.repeats }))).flat());

/** Seconds left of a time step after `elapsed`; null for a distance step (no GPS here: you tap next). */
export const secondsLeft = (step: Step, elapsed: number): number | null =>
    step.endsBy === "Time" ? Math.max(0, step.amount - Math.floor(elapsed)) : null;

/** The cached sessions, so the guide opens offline. */
const KEY = "bloom.cardioSessions";
export const rememberSessions = (sessions: Session[]) => {
    try { localStorage.setItem(KEY, JSON.stringify(sessions)); } catch { /* storage full or off: the guide then needs the network */ }
};
export const cachedSessions = (): Session[] => {
    try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Session[]; } catch { return []; }
};
export const cachedSession = (id: string): Session | null => cachedSessions().find(s => s.id === id) ?? null;
