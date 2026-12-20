import { t } from "../../i18n/index.ts";
import type { UnusualNightsData } from "./api.ts";

// Unusual nights in words (#324). The words stay "unusual" and name the signals: naming a cause would make this a
// medical claim (EU MDR), which unusualNightsText.test.ts guards in every language.
const names: Record<UnusualNightsData["signals"][number], () => string> = {
    RestingHr: () => t("resting heart rate"),
    RespiratoryRate: () => t("breathing rate"),
    SkinTemperature: () => t("skin temperature"),
};

export function unusualNightsText({ signals }: UnusualNightsData): string {
    const words = signals.map(s => names[s]());
    const list = t("{value} and {value2}", { value: words.slice(0, -1).join(", "), value2: words.at(-1) ?? "" });
    return t("Two unusual nights: {signals} higher than usual", { signals: list });
}
