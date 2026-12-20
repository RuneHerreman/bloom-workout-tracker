import type { Session } from "../cardio-sessions/api.ts";
import { totals, unroll } from "../cardio-sessions/stepMath.ts";
import { t } from "../../i18n/index.ts";

/** A session with a hard part: at least one work step. */
export const isHard = (session: Pick<Session, "blocks">) => unroll(session.blocks).some(s => s.kind === "Work");

/**
 * The easy version of a hard session (#352): the same time in zone 2, one steady step. Null for an easy session, or one
 * with no time to go by (distance steps without a pace). It is a new dated session, so the plan stays as it was.
 */
export function easySwap(session: Session, id: string, date: string): Session | null {
    if (!isHard(session)) return null;
    const seconds = totals(session, null).seconds;
    if (seconds <= 0) return null;
    return {
        id, sport: session.sport, date, name: t("Easy {name}", { name: session.name }),
        blocks: [{ repeats: 1, steps: [{ kind: "Recovery", endsBy: "Time", amount: seconds, target: "HeartRateZone", targetValue: 2 }] }],
    };
}
