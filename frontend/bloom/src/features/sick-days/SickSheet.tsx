import type { RefObject } from "react";
import Sheet from "../../components/ui/Sheet.tsx";
import SickForm, { type SickFormProps } from "./SickForm.tsx";
import { t } from "../../i18n/index.ts";

/** The sick days form in a popup of its own: from the dashboard, the question under unusual nights, and a period on the profile. */
function SickSheet({ anchor, title, ...form }: SickFormProps & {
    anchor: RefObject<HTMLElement | null>;
    /** Over a new period; "Add sick days" without. */
    title?: string;
}) {
    return (
        <Sheet title={form.better ? t("I'm better") : form.period ? t("Sick") : title ?? t("Add sick days")} anchor={anchor} width={19} onClose={form.onClose}>
            <SickForm {...form} />
        </Sheet>
    );
}

export default SickSheet;
