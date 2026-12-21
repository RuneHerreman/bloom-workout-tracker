import { formatMinutes } from "./duration.ts";
import { sugarPlan } from "./fuelMath.ts";
import { t } from "../../i18n/index.ts";

/** Grams of table sugar per bottle, with a timeline of sips and when to start the next bottle. */
export default function SugarWater({ minutes, limit, bottleMl, rate }: { minutes: number; limit: number; bottleMl: number; /** Overrides the rate the session's length gives. */ rate?: number }) {
    const plan = sugarPlan(minutes, limit, bottleMl, rate);
    if (!plan) return <p>{t("Under an hour: water is enough.")}</p>;
    return (
        <div className="fuel-block">
            <p className="fuel-rate">
                <b>{t("{grams} g/h", { grams: plan.gramsPerHour })}</b>
                <span className="fuel-muted">{t("{grams} g in total", { grams: plan.totalGrams })}</span>
            </p>
            <p>{t("{bottles} × {ml} ml bottles of {grams} g sugar", { bottles: plan.bottles, ml: bottleMl, grams: plan.gramsPerBottle })}</p>
            <p className="fuel-muted">{t("Add a pinch of salt.")}</p>
            <ol className="fuel-times" aria-label={t("When to start each bottle")}>
                {plan.bottleStarts.map((at, i) => <li key={i}>{t("Bottle {n} at {time}", { n: i + 1, time: formatMinutes(at) })}</li>)}
            </ol>
            {plan.sipAt.length > 0 && (
                <>
                    <p className="fuel-muted">{t("A few sips every 15 minutes, none in the last 10:")}</p>
                    <ol className="fuel-times" aria-label={t("When to sip")}>
                        {plan.sipAt.map((at, i) => <li key={i}>{formatMinutes(at)}</li>)}
                    </ol>
                </>
            )}
        </div>
    );
}
