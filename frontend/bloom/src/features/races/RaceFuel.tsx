import { useState } from "react";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import MoreLink from "../../components/ui/MoreLink.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import { useBodyWeight } from "../body/useBodyWeight.ts";
import type { CardioFuel, Race } from "../cardio-fuel/api.ts";
import { raceMeals } from "../cardio-fuel/fuelMath.ts";
import FuelSchedule from "../cardio-fuel/FuelSchedule.tsx";
import { readGel } from "../cardio-fuel/gel.ts";
import { useMealIdeas } from "../cardio-fuel/MealPicks.tsx";
import { useFuelChoice } from "../cardio-fuel/useFuelChoice.ts";
import { t } from "../../i18n/index.ts";
import "../cardio-fuel/cardio-fuel.css";

/** "HH:mm" a number of hours before the start. */
const before = (start: string, hours: number) => `${String((Number(start.slice(0, 2)) + 24 - hours) % 24).padStart(2, "0")}${start.slice(2, 5)}`;

/** The meals around a race, then what to take during it. */
export default function RaceFuel({ race, fuel }: { race: Race; fuel: CardioFuel }) {
    const weightKg = useBodyWeight()(new Date().toISOString());
    const meals = weightKg ? raceMeals(race.minutes, weightKg) : null;
    const ideas = useMealIdeas();
    const [gelG] = useState(readGel);
    const [bottle] = useFuelChoice();
    return (
        <Card as="section" aria-label={t("Fuel")}>
            <CardHeader title={t("Fuel")} action={<MoreLink to="/tools/cardio-fuel">{t("Gels and limit")}</MoreLink>} />
            <div className="fuel-plan">
                {meals ? (
                    <StatGrid groups={[{ label: t("Carbs"), stats: [
                        ...(meals.dayBeforeCarbs ? [{ label: t("Day before"), value: meals.dayBeforeCarbs, unit: "g", note: ideas(meals.dayBeforeCarbs) }] : []),
                        { label: t("Breakfast {time}", { time: before(race.startTime, 3) }), value: meals.breakfastCarbs, unit: "g", note: ideas(meals.breakfastCarbs) },
                        { label: t("After the race"), value: meals.afterCarbs, unit: `g ${t("+ {grams} g protein", { grams: meals.afterProtein })}`, note: ideas(meals.afterCarbs) },
                    ] }]} />
                ) : (
                    <p className="fuel-muted">{t("Log your weight to see the meals.")} <Button variant="link" to="/insights">{t("Log weight")}</Button></p>
                )}
                <section className="ui-stat-group" aria-label={t("During the race")}>
                    <h3 className="ui-stat-group-label" aria-hidden>{t("During the race")}</h3>
                    <FuelSchedule session={race} limit={fuel.limitGramsPerHour} gelG={gelG} bottleMl={bottle} />
                </section>
            </div>
        </Card>
    );
}
