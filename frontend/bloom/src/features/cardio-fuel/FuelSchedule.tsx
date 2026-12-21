import { carbRate, fuelBlock, triathlonBlocks, type FuelBlock, type FuelSport } from "./fuelMath.ts";
import { formatMinutes } from "./duration.ts";
import SugarWater from "./SugarWater.tsx";
import { t } from "../../i18n/index.ts";

export interface Session {
    sport: FuelSport;
    minutes: number;
    swimMinutes?: number | null;
    bikeMinutes?: number | null;
}

function Block({ label, block }: { label?: string; block: FuelBlock }) {
    return (
        <div className="fuel-block">
            <p className="fuel-rate">
                {label && <span>{label}</span>}
                <b>{t("{grams} g/h", { grams: block.gramsPerHour })}</b>
                <span className="fuel-muted">{t("{grams} g in total", { grams: block.grams })}</span>
            </p>
            {block.takeAt.length > 0 && (
                <ol className="fuel-times" aria-label={t("When to take a gel")}>
                    {block.takeAt.map((at, i) => <li key={i}>{formatMinutes(at)}</li>)}
                </ol>
            )}
        </div>
    );
}

/** What to take during a session, and when. */
export default function FuelSchedule({ session, limit, gelG, bottleMl, rate }: { session: Session; limit: number; gelG: number; /** Sugar water in a bottle of this size instead of gels (not for a triathlon). */ bottleMl?: number | null; /** A fuel rehearsal's rate: the race's, not the one this session's length gives. */ rate?: number }) {
    const { sport, minutes, swimMinutes, bikeMinutes } = session;
    const grams = rate ?? carbRate(minutes, limit);
    if (grams === 0) return <p>{t("Under an hour: water is enough.")}</p>;
    if (bottleMl && sport !== "Triathlon") return <SugarWater minutes={minutes} limit={limit} bottleMl={bottleMl} rate={rate} />;
    const tri = sport === "Triathlon" && swimMinutes != null && bikeMinutes != null
        ? triathlonBlocks(swimMinutes, bikeMinutes, minutes - swimMinutes - bikeMinutes, limit, gelG)
        : null;
    return (
        <>
            {tri
                ? <><Block label={t("Bike")} block={tri.bike} /><Block label={t("Run")} block={tri.run} /></>
                : <Block block={fuelBlock(minutes, grams, gelG)} />}
            <p className="fuel-muted">{t("Drink 400–800 ml an hour.")}</p>
        </>
    );
}
