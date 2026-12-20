import type { Sport } from "./api.ts";
import { t } from "../../i18n/index.ts";

export const SPORTS: { value: Sport; label: string }[] = [
    { value: "Run", label: t("Run") },
    { value: "Ride", label: t("Ride") },
    { value: "Swim", label: t("Swim") },
];
