import GearSection from "./GearSection.tsx";
import CustomExercisesSection from "./CustomExercisesSection.tsx";
import { writeOpenReadOnly } from "../logbook/logViewPref.ts";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import {t} from "../../i18n/index.ts";

interface TrainingSectionProps {
    openReadOnly: boolean;
    gear: string[];
    gearIcons: Record<string, string>;
    gearLimits: Record<string, number>;
    setOpenReadOnly: (v: boolean) => void;
}

function TrainingSection({ openReadOnly, gear, gearIcons, gearLimits, setOpenReadOnly }: TrainingSectionProps) {
    return (
        <>
            <Card as="section" className="profile-section" id="logbook">
                <CardHeader title={t("Logbook")} />
                <SettingRow label={t("Open logs in compact view")} info={t("Saved logs open read-only and dense; press Edit to change one. Saved on this device.")}
                    checked={openReadOnly} onChange={v => { setOpenReadOnly(v); writeOpenReadOnly(v); }} />
            </Card>
            <GearSection initialGear={gear} initialIcons={gearIcons} initialLimits={gearLimits} />
            <CustomExercisesSection />
        </>
    );
}

export default TrainingSection;
