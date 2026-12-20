import type { FuelSport } from "./fuelMath.ts";
import { t } from "../../i18n/index.ts";

export const SPORTS: { value: FuelSport; label: string }[] = [
    { value: "Running", label: t("Running") },
    { value: "Cycling", label: t("Cycling") },
    { value: "Triathlon", label: t("Triathlon") },
];
