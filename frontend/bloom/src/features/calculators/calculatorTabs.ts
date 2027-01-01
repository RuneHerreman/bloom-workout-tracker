import { cardioFuelOn } from "../../components/navigation.ts";
import type { Preferences } from "../settings/types.ts";
import { t } from "../../i18n/index.ts";

export type CalculatorTab = "macros" | "fuel" | "1rm";

/** Each calculator, and the setting that turns it off. */
export const CALCULATORS: { tab: CalculatorTab; label: string; setting?: string; on: (p: Preferences) => boolean }[] = [
    { tab: "macros", label: t("Macros"), setting: "nutrition", on: p => p.modules.nutrition },
    { tab: "fuel", label: t("Fuel"), setting: "cardioFuel", on: cardioFuelOn },
    { tab: "1rm", label: "1RM", on: () => true },
];
