import { Link } from "react-router-dom";
import type { ExpenditureData, StepAdjustmentData } from "../types.ts";
import InfoHint from "../../../components/general/InfoHint.tsx";
import { formatKcal } from "../foodMath.ts";

const SURE: Record<string, string> = { Low: "low", Medium: "medium", High: "high" };

/** "+180 kcal for 4,500 extra steps so far" (#133). */
function stepNote(steps: StepAdjustmentData, today: boolean): string {
    if (steps.needsData) return "Step adjustment needs more step data";
    const sign = steps.kcal > 0 ? "+" : "−";
    const count = Math.abs(steps.extraSteps).toLocaleString("en-GB");
    return `${sign}${formatKcal(Math.abs(steps.kcal))} kcal for ${count} ${steps.extraSteps > 0 ? "extra" : "fewer"} steps${today ? " so far" : ""}`;
}

/**
 * What Bloom thinks you burn a day (#110), and how sure it is. Until there's enough logging it shows the formula
 * estimate (or the MacroFactor estimate it starts from) and what it still needs.
 */
function ExpenditureLine({ expenditure, steps, today }: { expenditure: ExpenditureData; steps: StepAdjustmentData | null; today: boolean }) {
    const fromFormula = expenditure.quality === "Formula";
    const fromImport = expenditure.quality === "Imported";
    return (
        <div className="food-expenditure">
            <Link to="/insights/expenditure" className="food-expenditure-label food-expenditure-link">Expenditure</Link>
            <b>~{formatKcal(expenditure.kcal + (steps?.kcal ?? 0))} kcal</b>
            <span className="food-muted food-expenditure-note">
                {fromImport ? "Starting from your MacroFactor estimate"
                    : fromFormula ? `formula, ${expenditure.reason ?? "needs more data"}` : `how sure: ${SURE[expenditure.quality] ?? "low"}`}
            </span>
            <InfoHint title="Expenditure" label="How expenditure is worked out">
                {fromImport
                    ? "This is where MacroFactor's imported estimate left off. With a week of complete food days and regular weigh-ins it starts following your own data."
                    : fromFormula
                    ? "For now this is a formula: resting energy from your weight, height, age and sex, times how active you are. With a week of complete food days and regular weigh-ins it starts following your own data."
                    : "Worked out from what you ate on complete days and how your weight trend moved over the last three weeks. The more you log and weigh in, the surer it gets."}
                {expenditure.reason && !fromFormula ? ` Right now it ${expenditure.reason}.` : ""}
            </InfoHint>
            {steps && (steps.needsData || steps.kcal !== 0) && (
                <span className="food-muted food-expenditure-note">{stepNote(steps, today)}</span>
            )}
        </div>
    );
}

export default ExpenditureLine;
