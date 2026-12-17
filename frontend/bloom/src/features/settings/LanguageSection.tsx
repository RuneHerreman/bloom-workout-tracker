import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Select from "../../components/ui/Select.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import { currentLanguage, LANGUAGES, setLanguage, t, type Language } from "../../i18n/index.ts";

/** The app's language on this device. English is the off position. */
function LanguageSection() {
    return (
        <Card as="section" className="profile-section" id="language">
            <CardHeader title={t("Language")} />
            <div className="settings-rows">
                <SettingRow label={t("App language")} hint={t("Emails and some server messages are still in English.")} control={id =>
                    <Select size="sm" aria-labelledby={id} value={currentLanguage()} onChange={v => setLanguage(v as Language)}
                        options={LANGUAGES.map(l => ({ value: l.value, label: l.label }))} />} />
            </div>
        </Card>
    );
}

export default LanguageSection;
