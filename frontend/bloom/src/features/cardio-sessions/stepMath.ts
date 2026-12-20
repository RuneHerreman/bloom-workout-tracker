import type { Block, Session, Step } from "./api.ts";

const paceMetres = (sport: Session["sport"]) => (sport === "Swim" ? 100 : 1000);

/** A step's pace in seconds per `paceMetres`, from its target, else the recent pace (never for a swim). */
const paceOf = (s: Step, sport: Session["sport"], recent: number | null) =>
    s.target === "Pace" ? s.targetValue : sport === "Swim" ? null : recent;

export const unroll = (blocks: Block[]): Step[] => blocks.flatMap(b => Array.from({ length: b.repeats }, () => b.steps).flat());

/** Seconds and metres of a session; what has no length or pace to go by adds nothing. Mirrors the server's totals. */
export function totals(session: Pick<Session, "sport" | "blocks">, recentPace: number | null) {
    const per = paceMetres(session.sport);
    let seconds = 0, metres = 0;
    for (const s of unroll(session.blocks)) {
        const pace = paceOf(s, session.sport, recentPace);
        if (s.endsBy === "Time") {
            seconds += s.amount;
            if (pace) metres += s.amount / pace * per;
        } else {
            metres += s.amount;
            if (pace) seconds += s.amount / per * pace;
        }
    }
    return { seconds: Math.round(seconds), metres: Math.round(metres) };
}

/** "4:05" → 245; null when it isn't a time. */
export function parseClock(text: string): number | null {
    const m = /^(\d{1,3}):([0-5]\d)$/.exec(text.trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function formatClock(seconds: number): string {
    const s = Math.round(seconds);
    const h = Math.floor(s / 3600);
    const rest = s % 3600;
    const mm = Math.floor(rest / 60);
    const ss = String(rest % 60).padStart(2, "0");
    return h > 0 ? `${h}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}

/** One bar per step, as wide as it lasts (by its pace, else by its length), as tall as it is hard. */
export function intensity(s: Step): number {
    if (s.target === "HeartRateZone" && s.targetValue) return s.targetValue / 5;
    if (s.kind === "Work") return 0.9;
    if (s.kind === "Recovery") return 0.3;
    return 0.5;
}

/** A run or ride with one step from a quick log: sport, distance in metres, time in seconds. */
export function quickSession(id: string, sport: Session["sport"], metres: number, seconds: number, date: string): Session {
    const name = sport === "Swim" ? `${metres} m` : `${Math.round(metres / 100) / 10} km`;
    return {
        id, name, sport, date,
        blocks: [{ repeats: 1, steps: [{ kind: "Work", endsBy: "Distance", amount: metres, target: "Pace", targetValue: Math.round(seconds / (metres / paceMetres(sport))) }] }],
    };
}
