import { t } from "../../../i18n/index.ts";

/** How far back the 1RM graph goes. */
export const RANGES = [
    { key: "3m", label: "3m", days: 91 },
    { key: "6m", label: "6m", days: 182 },
    { key: "1y", label: "1y", days: 365 },
    { key: "all", label: t("All"), days: Infinity },
] as const;
export type RangeKey = (typeof RANGES)[number]["key"];
