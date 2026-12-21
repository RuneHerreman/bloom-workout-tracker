import FuelTimeline from "./FuelTimeline.tsx";
import { sugarPlan } from "./fuelMath.ts";
import { t } from "../../i18n/index.ts";

/** Grams of table sugar per bottle, with a timeline of sips and when to start the next bottle. */
export default function SugarWater({ minutes, limit, bottleMl, rate }: { minutes: number; limit: number; bottleMl: number; /** Overrides the rate the session's length gives. */ rate?: number }) {
    const plan = sugarPlan(minutes, limit, bottleMl, rate);
    if (!plan) return <p className="fuel-muted">{t("Under an hour: water is enough.")}</p>;
    return (
        <div className="fuel-block">
            <p className="fuel-rate">
                <b>{t("{grams} g/h", { grams: plan.gramsPerHour })}</b>
                <span className="fuel-muted">{t("{grams} g in total", { grams: plan.totalGrams })}</span>
            </p>
            {/* A new bottle is a labelled moment; the sips in between are small ticks. */}
            <FuelTimeline minutes={minutes} label={t("When to start each bottle and sip")} marks={[
                ...plan.sipAt.filter(at => !plan.bottleStarts.includes(at)).map(at => ({ at })),
                ...plan.bottleStarts.map((at, i) => ({ at, major: true, note: t("Bottle {n}", { n: i + 1 }) })),
            ]} />
            <p className="fuel-muted">
                {t("Each {ml} ml bottle: {grams} g sugar and a pinch of salt.", { ml: bottleMl, grams: plan.gramsPerBottle })}
                {plan.sipAt.length > 0 && ` ${t("A few sips every 15 minutes, none in the last 10.")}`}
            </p>
        </div>
    );
}
