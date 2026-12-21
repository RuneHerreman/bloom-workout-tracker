import Segmented from "../../components/general/Segmented.tsx";
import { t } from "../../i18n/index.ts";

export default function FuelChoice({ bottle, onChange }: { bottle: number | null; onChange: (ml: number | null) => void }) {
    return (
        <Segmented label={t("Fuel with")} fill size="sm" value={bottle ? String(bottle) : "gel"}
            onChange={v => onChange(v === "gel" ? null : Number(v))}
            options={[{ value: "gel", label: t("Gels") }, { value: "500", label: t("Sugar water 500 ml") }, { value: "750", label: t("Sugar water 750 ml") }]} />
    );
}
