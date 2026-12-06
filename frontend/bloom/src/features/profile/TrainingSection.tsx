import GearSection from "./GearSection.tsx";
import CustomExercisesSection from "./CustomExercisesSection.tsx";
import { writeOpenReadOnly } from "../logbook/logViewPref.ts";

interface TrainingSectionProps {
    openReadOnly: boolean;
    gear: string[];
    gearIcons: Record<string, string>;
    setOpenReadOnly: (v: boolean) => void;
}

function TrainingSection({ openReadOnly, gear, gearIcons, setOpenReadOnly }: TrainingSectionProps) {
    return (
        <>
            <section className="profile-section" id="logbook">
                <div className="profile-section-head">
                    <h2 className="profile-section-title">Logbook</h2>
                    <p className="profile-section-desc">How saved workouts open. Saved on this device.</p>
                </div>
                <div className="profile-toggle-row">
                    <div className="profile-toggle-text">
                        <span id="openReadOnlyLabel" className="profile-toggle-label">Open logs in compact view</span>
                        <span className="profile-toggle-hint">
                            {openReadOnly
                                ? "Logs open read-only and dense; press Edit to change one."
                                : "Logs open in the editor. Switch a log to compact view from its header."}
                        </span>
                    </div>
                    <button type="button" role="switch" className="profile-switch" aria-checked={openReadOnly}
                        aria-labelledby="openReadOnlyLabel"
                        onClick={() => { setOpenReadOnly(!openReadOnly); writeOpenReadOnly(!openReadOnly); }}>
                        <span className="profile-switch-thumb" aria-hidden />
                    </button>
                </div>
            </section>
            <GearSection initialGear={gear} initialIcons={gearIcons} />
            <CustomExercisesSection />
        </>
    );
}

export default TrainingSection;
