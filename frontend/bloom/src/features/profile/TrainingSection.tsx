import GearSection from "./GearSection.tsx";
import CustomExercisesSection from "./CustomExercisesSection.tsx";
import { writeOpenReadOnly } from "../logbook/logViewPref.ts";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";

interface TrainingSectionProps {
    openReadOnly: boolean;
    gear: string[];
    gearIcons: Record<string, string>;
    setOpenReadOnly: (v: boolean) => void;
}

function TrainingSection({ openReadOnly, gear, gearIcons, setOpenReadOnly }: TrainingSectionProps) {
    return (
        <>
            <Card as="section" className="profile-section" id="logbook">
                <CardHeader title="Logbook" />
                <SettingRow label="Open logs in compact view" info="Saved logs open read-only and dense; press Edit to change one. Saved on this device."
                    checked={openReadOnly} onChange={v => { setOpenReadOnly(v); writeOpenReadOnly(v); }} />
            </Card>
            <GearSection initialGear={gear} initialIcons={gearIcons} />
            <CustomExercisesSection />
        </>
    );
}

export default TrainingSection;
