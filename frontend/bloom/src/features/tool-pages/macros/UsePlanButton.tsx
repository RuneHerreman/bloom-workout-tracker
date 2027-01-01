import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check } from "../../../components/icons/index.tsx";
import Button from "../../../components/ui/Button.tsx";
import { checkInNow, getWeeklyCheckIn, setGoal } from "../../food/api.ts";
import type { WeightGoal } from "../../food/types.ts";
import { localToday } from "../../body/api.ts";
import {t} from "../../../i18n/index.ts";

const GOAL: Record<"lose" | "maintain" | "gain", WeightGoal> = { lose: "Lose", maintain: "Maintain", gain: "Gain" };

/**
 * Saves what the calculator shows as your nutrition plan: the goal, rate and protein become the food log's goal, and
 * Bloom adjusts the targets from your expenditure every week, until the target weight (if any) is reached. Split and check-in day are kept.
 */
function UsePlanButton({ goal, rate, protein, targetKg, shiftPct, disabled }: {
    goal: "lose" | "maintain" | "gain"; rate: number; protein: number;
    /** The weight to reach (#193); null = none. */
    targetKg: number | null;
    /** More on training days, in %; null = keep what the goal has. */
    shiftPct: number | null;
    disabled?: boolean;
}) {
    const navigate = useNavigate();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function use() {
        setBusy(true);
        setError(null);
        try {
            const today = localToday();
            const current = (await getWeeklyCheckIn().catch(() => null))?.goal ?? null;
            await setGoal({
                goal: GOAL[goal],
                ratePct: goal === "maintain" ? 0 : rate,
                proteinPerKg: protein,
                split: current?.split ?? "Balanced",
                checkInDay: current?.checkInDay ?? "Monday",
                trainingShiftPct: shiftPct ?? current?.trainingShiftPct ?? 0,
                from: today,
                targetWeightKg: goal === "maintain" ? null : targetKg,
            });
            await checkInNow(today).catch(() => null);
            navigate("/food", { state: { notice: t("Plan saved. Bloom suggests new targets every week.") } });
        } catch (e) {
            setError((e as { error?: string })?.error ?? t("Couldn't save the plan. Try again."));
            setBusy(false);
        }
    }

    return (
        <div className="tool-use-plan">
            <Button variant="primary" icon={<Check aria-hidden />} busy={busy} disabled={disabled} onClick={use}>{t("Use as my plan")}</Button>
            {error && <p className="ui-field-hint error" role="alert">{error}</p>}
        </div>
    );
}

export default UsePlanButton;
