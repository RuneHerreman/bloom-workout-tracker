import { carbRate, fuelBlock, triathlonBlocks, type FuelBlock, type FuelSport } from "./fuelMath.ts";
import SugarWater from "./SugarWater.tsx";
import FuelTimeline from "./FuelTimeline.tsx";
import { t } from "../../i18n/index.ts";

export interface Session {
    sport: FuelSport;
    minutes: number;
    swimMinutes?: number | null;
    bikeMinutes?: number | null;
    transition1Minutes?: number | null;
    transition2Minutes?: number | null;
}

function Block({ label, block, minutes }: { label?: string; block: FuelBlock; minutes: number }) {
    return (
        <div className="fuel-block">
            <p className="fuel-rate">
                {label && <span>{label}</span>}
                <b>{t("{grams} g/h", { grams: block.gramsPerHour })}</b>
                <span className="fuel-muted">{t("{grams} g in total", { grams: block.grams })}</span>
            </p>
            {block.takeAt.length > 0 && (
                <FuelTimeline minutes={minutes} label={t("When to take a gel")} marks={block.takeAt.map(at => ({ at, major: true }))} />
            )}
        </div>
    );
}

/** What to take during a session, and when. */
export default function FuelSchedule({ session, limit, gelG, bottleMl, rate }: { session: Session; limit: number; gelG: number; /** Sugar water in a bottle of this size instead of gels (not for a triathlon). */ bottleMl?: number | null; /** A fuel rehearsal's rate: the race's, not the one this session's length gives. */ rate?: number }) {
    const { sport, minutes, swimMinutes, bikeMinutes } = session;
    const run = minutes - (swimMinutes ?? 0) - (bikeMinutes ?? 0) - (session.transition1Minutes ?? 0) - (session.transition2Minutes ?? 0);
    const grams = rate ?? carbRate(minutes, limit);
    if (grams === 0) return <p className="fuel-muted">{t("Under an hour: water is enough.")}</p>;
    if (bottleMl && sport !== "Triathlon") return <SugarWater minutes={minutes} limit={limit} bottleMl={bottleMl} rate={rate} />;
    const tri = sport === "Triathlon" && swimMinutes != null && bikeMinutes != null
        ? triathlonBlocks(swimMinutes, bikeMinutes, run, limit, gelG)
        : null;
    return (
        <>
            {tri
                ? <><Block label={t("Bike")} block={tri.bike} minutes={bikeMinutes!} /><Block label={t("Run")} block={tri.run} minutes={run} /></>
                : <Block block={fuelBlock(minutes, grams, gelG)} minutes={minutes} />}
            <p className="fuel-muted">{t("Drink 400–800 ml an hour.")}</p>
        </>
    );
}
