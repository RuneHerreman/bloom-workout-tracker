import { useState } from "react";
import Button from "../../components/ui/Button.tsx";
import { setGutLimit, type CardioFuel } from "./api.ts";
import { suggestedLimit } from "./fuelMath.ts";
import { t } from "../../i18n/index.ts";

/** A new gut limit from how the last sessions went; it only changes when you say so. */
export default function LimitSuggestion({ fuel, onChange }: { fuel: CardioFuel; onChange: (fuel: CardioFuel) => void }) {
    const [busy, setBusy] = useState(false);
    const next = suggestedLimit(fuel.limitGramsPerHour, fuel.limitSetAt, fuel.intakes);
    if (next == null) return null;
    // Keeping the current limit counts as setting it, so the same sessions don't ask again.
    const set = (grams: number) => {
        setBusy(true);
        setGutLimit(grams).then(onChange, () => {}).finally(() => setBusy(false));
    };
    return (
        <div className="ui-panel fuel-suggestion" role="status">
            <p>{next > fuel.limitGramsPerHour
                ? t("Your stomach has been fine. Try {grams} g/h?", { grams: next })
                : t("Your stomach had trouble. Go down to {grams} g/h?", { grams: next })}</p>
            <div className="fuel-form-actions">
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => set(fuel.limitGramsPerHour)}>{t("Not now")}</Button>
                <Button variant="soft" size="sm" disabled={busy} onClick={() => set(next)}>{t("Use {grams} g/h", { grams: next })}</Button>
            </div>
        </div>
    );
}
