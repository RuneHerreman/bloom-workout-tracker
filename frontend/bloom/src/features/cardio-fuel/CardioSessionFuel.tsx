import { Bottle } from "../../components/icons/index.tsx";
import { Link } from "react-router-dom";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { cardioFuelOn } from "../../components/navigation.ts";
import { formatMinutes } from "./duration.ts";
import { t } from "../../i18n/index.ts";

/** A long run or ride on the logbook: one icon button to the fuel page, its calculator already filled in. Not for swims. */
export default function CardioSessionFuel({ sport, seconds }: { sport: "Run" | "Ride" | "Swim"; seconds: number }) {
    const on = cardioFuelOn(usePreferences().preferences);
    const minutes = Math.round(seconds / 60);
    if (!on || sport === "Swim" || minutes < 60) return null;
    const query = new URLSearchParams({ sport: sport === "Run" ? "Running" : "Cycling", time: formatMinutes(minutes) });
    return (
        <Link className="exercise-delete-btn exercise-swap-btn exercise-fuel-btn" aria-label={t("Cardio fuel")} title={t("Cardio fuel")} to={`/tools/cardio-fuel?${query}`}><Bottle size={20} /></Link>
    );
}
