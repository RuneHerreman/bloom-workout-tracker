import { Link } from "react-router-dom";
import { Bottle } from "../../components/icons/index.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { cardioFuelOn } from "../../components/navigation.ts";
import { formatMinutes } from "./duration.ts";
import { t } from "../../i18n/index.ts";

/** A long run or ride: one icon button in the exercise card's header, to the fuel page with its calculator filled in. */
export default function CardioSessionFuel({ sport, seconds }: { sport: "Run" | "Ride"; seconds: number }) {
    const on = cardioFuelOn(usePreferences().preferences);
    const minutes = Math.round(seconds / 60);
    if (!on || minutes < 60) return null;
    const query = new URLSearchParams({ sport: sport === "Run" ? "Running" : "Cycling", time: formatMinutes(minutes) });
    return (
        <Link className="exercise-delete-btn exercise-swap-btn exercise-fuel-btn" aria-label={t("Cardio fuel")} title={t("Cardio fuel")} to={`/tools/cardio-fuel?${query}`}><Bottle size={20} /></Link>
    );
}
