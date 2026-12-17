import LogWeightButton from "../body/LogWeightButton.tsx";
import type { Sex } from "../auth/api.ts";
import { localToday, formatEntryDate, type BodyEntry } from "../body/api.ts";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { Num } from "../../components/ui/DataTable.tsx";
import DatePicker from "../../components/ui/DatePicker.tsx";
import {t} from "../../i18n/index.ts";

interface BodySectionProps {
    weight: number;
    height: number;
    birthDate: string;
    sex: Sex | "";
    activeDays: number;
    lastWeighIn: BodyEntry | null;
    setHeight: (v: number) => void;
    setBirthDate: (v: string) => void;
    setSex: (v: Sex | "") => void;
    setActiveDays: (v: number) => void;
    handleLogged: (entry: BodyEntry) => void;
}

const SEXES = [
    { value: "Male", label: t("Male") },
    { value: "Female", label: t("Female") },
    { value: "unset", label: t("Not set") },
] as const;

const ACTIVE_DAYS = [0, 1, 2, 3, 4, 5, 6, 7].map(d => ({ value: String(d), label: String(d) }));

function BodySection({
    weight, height, birthDate, sex, activeDays, lastWeighIn,
    setHeight, setBirthDate, setSex, setActiveDays, handleLogged,
}: BodySectionProps) {
    return (
        <Card as="section" className="profile-section" id="body">
            <CardHeader title={t("Body")} subtitle={t("For calorie and macro targets")} />
            <FieldGrid>
                <Field label={t("Weight")} hint={lastWeighIn ? (lastWeighIn.date === localToday() ? t("Logged today") : t("Logged {value}", { value: formatEntryDate(lastWeighIn.date) })) : undefined}>
                    <div className="profile-weight">
                        <span className="profile-weight-value"><Num value={weight.toLocaleString("en-GB", { maximumFractionDigits: 2 })} unit="kg" /></span>
                        <LogWeightButton onLogged={handleLogged} />
                    </div>
                </Field>
                <Field label={t("Height")}><Input type="number" inputMode="numeric" value={height} min={1} max={300} suffix="cm" onChange={e => setHeight(Number(e.target.value))} /></Field>
                <Field label={t("Date of birth")}><DatePicker value={birthDate} max={new Date().toISOString().split("T")[0]} onChange={setBirthDate} /></Field>
                <Field label={t("Sex")} info={t("Used in the calorie formula and for heart-rate zones.")}>
                    <Segmented label={t("Sex")} fill value={sex || "unset"} onChange={v => setSex(v === "unset" ? "" : v)} options={SEXES} />
                </Field>
                <Field label={t("Training days per week")} wide>
                    <Segmented label={t("Training days per week")} fill value={String(activeDays)} onChange={v => setActiveDays(Number(v))} options={ACTIVE_DAYS} />
                </Field>
            </FieldGrid>
        </Card>
    );
}

export default BodySection;
