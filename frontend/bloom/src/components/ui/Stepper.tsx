import { ChevronLeft, ChevronRight } from "lucide-react";
import "./ui.css";

interface StepperProps {
    /** What is shown ("2026 W50", "December 2026"). */
    value: string;
    onPrev: () => void;
    onNext: () => void;
    prevDisabled?: boolean;
    nextDisabled?: boolean;
    /** "week", "month", "year": names the buttons ("Previous week"). */
    unit: string;
}

/** Step through periods: previous, the current one, next. */
function Stepper({ value, onPrev, onNext, prevDisabled, nextDisabled, unit }: StepperProps) {
    return (
        <div className="ui-stepper" role="group" aria-label={`Choose ${unit}`}>
            <button type="button" onClick={onPrev} disabled={prevDisabled} aria-label={`Previous ${unit}`}><ChevronLeft size={16} /></button>
            <span className="ui-stepper-value" aria-live="polite">{value}</span>
            <button type="button" onClick={onNext} disabled={nextDisabled} aria-label={`Next ${unit}`}><ChevronRight size={16} /></button>
        </div>
    );
}

export default Stepper;
