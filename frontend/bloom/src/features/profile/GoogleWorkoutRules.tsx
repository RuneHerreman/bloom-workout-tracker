import { useState } from "react";
import Chip from "../../components/ui/Chip.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { setGoogleExerciseRules, type GoogleExerciseMode } from "../google-health/api.ts";

const MODES: { value: GoogleExerciseMode; label: string }[] = [
    { value: "Inbox", label: "Ask me" },
    { value: "Auto", label: "By rules" },
    { value: "Off", label: "Off" },
];

const CATEGORIES = [
    { value: "running", label: "Running" },
    { value: "cycling", label: "Cycling" },
    { value: "walking", label: "Walking" },
    { value: "swimming", label: "Swimming" },
    { value: "strength", label: "Strength" },
    { value: "other", label: "Other" },
];

const HINTS: Record<GoogleExerciseMode, string> = {
    Inbox: "Workouts from Google Health wait here until you log or dismiss them.",
    Auto: "Workouts that match are logged at once. The rest, and any that overlap a workout you logged yourself, wait here.",
    Off: "Bloom doesn't fetch workouts from Google Health.",
};

/** What happens to the workouts Google Health reports. Saved as soon as it changes. */
function GoogleWorkoutRules({ mode: initialMode, minMinutes: initialMinutes, categories: initialCategories }: {
    mode: GoogleExerciseMode;
    minMinutes: number;
    categories: string[];
}) {
    const [mode, setMode] = useState(initialMode);
    const [minMinutes, setMinMinutes] = useState(initialMinutes);
    const [categories, setCategories] = useState(initialCategories);
    const [error, setError] = useState<string | null>(null);

    async function save(next: { mode?: GoogleExerciseMode; minMinutes?: number; categories?: string[] }) {
        const rules = { mode: next.mode ?? mode, minMinutes: next.minMinutes ?? minMinutes, categories: next.categories ?? categories };
        setMode(rules.mode);
        setMinMinutes(rules.minMinutes);
        setCategories(rules.categories);
        setError(null);
        try {
            await setGoogleExerciseRules(rules);
        } catch {
            setError("Couldn't save that. Try again.");
        }
    }

    const toggle = (value: string) =>
        save({ categories: categories.includes(value) ? categories.filter(c => c !== value) : [...categories, value] });

    return (
        <div className="google-workout-rules" role="group" aria-label="Workouts from Google Health">
            <div className="google-workout-rules-head">
                <span className="google-workout-rules-title" id="google-workout-rules-title">Workouts from Google Health</span>
                <Segmented label="What to do with workouts" options={MODES} value={mode} onChange={value => save({ mode: value })} size="sm" />
            </div>
            <p className="google-workout-rules-hint">{HINTS[mode]}</p>
            {mode === "Auto" && (
                <>
                    <label className="google-workout-rules-minutes">
                        Only workouts of at least
                        <input type="number" inputMode="numeric" min={0} max={600} value={minMinutes}
                            onChange={e => setMinMinutes(Math.max(0, Math.min(600, Number(e.target.value) || 0)))}
                            onBlur={() => save({ minMinutes })} />
                        minutes
                    </label>
                    <div className="google-workout-rules-kinds" role="group" aria-label="Kinds of workout logged at once">
                        {CATEGORIES.map(c => (
                            <Chip key={c.value} selected={categories.includes(c.value)} onClick={() => toggle(c.value)}>{c.label}</Chip>
                        ))}
                    </div>
                    <p className="google-workout-rules-hint">{categories.length === 0 ? "Every kind of workout counts." : "Only the picked kinds are logged at once."}</p>
                </>
            )}
            {error && <div className="error-banner">{error}</div>}
        </div>
    );
}

export default GoogleWorkoutRules;
