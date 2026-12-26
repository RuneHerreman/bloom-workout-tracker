import { useState } from "react";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Select from "../../components/ui/Select.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import { chosenTimeZone, currentLanguage, LANGUAGES, setLanguage, setTimeZone, t, type Language } from "../../i18n/index.ts";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { availableSizes, displaySize, setDisplaySize } from "../../utils/displaySize.ts";
import { FOOD_REGIONS, regionName } from "./foodRegions.ts";

/** Belgium is what an empty food region means (the server's default). */
const HOME = "en:belgium";

const ZONES: string[] = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];

/** The app's language, your location (food search), and the time zone and display size on this device. English is the off position. */
function LanguageSection() {
    const { preferences, update } = usePreferences();
    const [zone, setZone] = useState(chosenTimeZone());
    const [size, setSize] = useState(displaySize);
    const country = preferences.loggingAids.foodCountry || HOME;
    return (
        <Card as="section" className="profile-section" id="language">
            <CardHeader title={t("Language")} />
            <div className="settings-rows">
                <SettingRow label={t("App language")} control={id =>
                    <Select size="sm" aria-labelledby={id} value={currentLanguage()} onChange={v => setLanguage(v as Language)}
                        options={LANGUAGES.map(l => ({ value: l.value, label: l.label }))} />} />
                <SettingRow label={t("Location")} hint={t("For the food search.")} control={id =>
                    <Select size="sm" aria-labelledby={id} value={country}
                        onChange={v => { void update({ loggingAids: { foodCountry: String(v) } }).catch(() => undefined); }}
                        options={FOOD_REGIONS.map(r => ({ value: r.tag, label: regionName(r.code) }))} />} />
                <SettingRow label={t("Time zone")} control={id =>
                    <Select size="sm" aria-labelledby={id} value={zone}
                        onChange={v => { setTimeZone(String(v)); setZone(String(v)); void update({}).catch(() => undefined); }}
                        options={[{ value: "", label: t("Automatic (this device)") }, ...ZONES.map(z => ({ value: z, label: z.replaceAll("_", " ") }))]} />} />
                <SettingRow label={t("Display size")} hint={t("On this device.")} control={id =>
                    <Select size="sm" aria-labelledby={id} value={String(size)}
                        onChange={v => { setDisplaySize(Number(v)); setSize(Number(v)); }}
                        options={availableSizes().map(s => ({ value: String(s), label: `${s}%` }))} />} />
            </div>
        </Card>
    );
}

export default LanguageSection;
