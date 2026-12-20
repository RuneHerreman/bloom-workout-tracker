import { useEffect, useState } from "react";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { cardioFuelOn } from "../../components/navigation.ts";
import { getCardioFuel } from "./api.ts";
import { readGel } from "./gel.ts";
import FuelChoice from "./FuelChoice.tsx";
import FuelSchedule from "./FuelSchedule.tsx";
import { useFuelChoice } from "./useFuelChoice.ts";
import { t } from "../../i18n/index.ts";
import "./cardio-fuel.css";

/** What to take for a cardio session with steps: its own sport and time, nothing to type. Not for swims. */
function Content({ sport, minutes }: { sport: "Running" | "Cycling"; minutes: number }) {
    const [limit, setLimit] = useState(60);
    const [bottle, setBottle] = useFuelChoice();
    useEffect(() => { getCardioFuel().then(f => setLimit(f.limitGramsPerHour), () => { /* the default limit */ }); }, []);
    return (
        <div className="fuel-card" aria-label={t("Cardio fuel")}>
            <FuelChoice bottle={bottle} onChange={setBottle} />
            <FuelSchedule session={{ sport, minutes }} limit={limit} gelG={readGel()} bottleMl={bottle} />
        </div>
    );
}

export default function CardioSessionFuel({ sport, seconds }: { sport: "Run" | "Ride" | "Swim"; seconds: number }) {
    const on = cardioFuelOn(usePreferences().preferences);
    const minutes = Math.round(seconds / 60);
    if (!on || sport === "Swim" || minutes < 60) return null;
    return <Content sport={sport === "Run" ? "Running" : "Cycling"} minutes={minutes} />;
}
