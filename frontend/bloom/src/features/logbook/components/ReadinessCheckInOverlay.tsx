import { useId, useState } from "react";
import Overlay from "../../../components/general/OverlayComponent.tsx";
import Button from "../../../components/ui/Button.tsx";
import type { CheckInAnswers } from "../../health/api.ts";
import SheetActions from "../../../components/ui/SheetActions.tsx";
import {t} from "../../../i18n/index.ts";

const ITEMS: { key: keyof CheckInAnswers; label: string; low: string; high: string }[] = [
    { key: "fatigue", label: t("Fatigue"), low: "Fresh", high: "Exhausted" },
    { key: "sleepQuality", label: t("Sleep quality"), low: "Terrible", high: "Great" },
    { key: "soreness", label: t("Soreness"), low: "None", high: t("Very sore") },
    { key: "stress", label: t("Stress"), low: "Relaxed", high: t("Very stressed") },
    { key: "mood", label: t("Mood"), low: t("Very low"), high: "Great" },
];

interface ReadinessCheckInOverlayProps {
    /** Stores the answers and starts the session; rejects when they couldn't be stored. */
    onSubmit: (answers: CheckInAnswers) => Promise<void>;
    /** Starts the session without answering. */
    onSkip: () => void;
}

/** Five quick questions before a session (#89). Closing it any way other than answering skips it. */
function ReadinessCheckInOverlay({ onSubmit, onSkip }: ReadinessCheckInOverlayProps) {
    const id = useId();
    const [answers, setAnswers] = useState<Partial<CheckInAnswers>>({});
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(false);
    const complete = ITEMS.every(i => answers[i.key] !== undefined);

    async function submit() {
        setSaving(true);
        setError(false);
        try {
            await onSubmit(answers as CheckInAnswers);
        } catch {
            setError(true);
            setSaving(false);
        }
    }

    return (
        <Overlay title={t("How do you feel?")} onClose={onSkip}>
            <div className="check-in">
                {ITEMS.map(item => (
                    <fieldset key={item.key} className="check-in-item">
                        <legend>{item.label}</legend>
                        <div className="check-in-scale">
                            {[1, 2, 3, 4, 5].map(n => (
                                <label key={n} className="check-in-option">
                                    <input
                                        type="radio"
                                        name={`${id}-${item.key}`}
                                        checked={answers[item.key] === n}
                                        onChange={() => setAnswers(a => ({ ...a, [item.key]: n }))}
                                        aria-label={n === 1 ? `1, ${item.low}` : n === 5 ? `5, ${item.high}` : String(n)}
                                    />
                                    <span>{n}</span>
                                </label>
                            ))}
                        </div>
                        <div className="check-in-ends" aria-hidden><span>{item.low}</span><span>{item.high}</span></div>
                    </fieldset>
                ))}
                {error && <p className="error-banner" role="alert">{t("Your check-in couldn't be saved. Try again, or skip it.")}</p>}
                <SheetActions>
                    <Button variant="secondary" disabled={saving} onClick={onSkip}>{t("Skip")}</Button>
                    <Button variant="primary" disabled={!complete || saving} onClick={submit}>{t("Start session")}</Button>
                </SheetActions>
            </div>
        </Overlay>
    );
}

export default ReadinessCheckInOverlay;
