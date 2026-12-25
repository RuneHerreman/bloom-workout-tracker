import Button from "../../components/ui/Button.tsx";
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
        <Button variant="ghost" size="sm" iconOnly className="exercise-delete-btn exercise-swap-btn exercise-fuel-btn" label={t("Cardio fuel")}
            to={`/tools/cardio-fuel?${query}`} icon={<Bottle size={20} />} />
    );
}
