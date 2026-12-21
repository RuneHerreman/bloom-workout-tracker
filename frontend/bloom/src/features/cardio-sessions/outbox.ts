import { isUnreachable } from "../../assets/js/data/apiClient.ts";
import { saveSession, type Session } from "./api.ts";

const KEY = "bloom.cardioSessions.outbox";

const read = (): Session[] => {
    try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Session[]; } catch { return []; }
};
const write = (sessions: Session[]) => {
    try { localStorage.setItem(KEY, JSON.stringify(sessions)); } catch { /* storage full or off: the save is then lost with the tab */ }
};

export const pending = (): Session[] => read();

/**
 * Saves a session; with no connection it is kept and sent later. The session's id is chosen by the client and the server
 * saves by it, so sending it twice never duplicates (like strength logging, `.agents/docs/logging.md`).
 */
export async function saveOrQueue(session: Session): Promise<{ session: Session; queued: boolean }> {
    try {
        return { session: await saveSession(session), queued: false };
    } catch (e) {
        if (!isUnreachable(e)) throw e;
        write([...read().filter(s => s.id !== session.id), session]);
        return { session, queued: true };
    }
}

/** Sends what was kept, oldest first; stops at the first failure and keeps the rest. */
export async function flushOutbox(): Promise<Session[]> {
    const sent: Session[] = [];
    for (const s of read()) {
        try { sent.push(await saveSession(s)); } catch { break; }
        write(read().filter(x => x.id !== s.id));
    }
    return sent;
}
