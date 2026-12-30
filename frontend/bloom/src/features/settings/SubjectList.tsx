import Card from "../../components/ui/Card.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import { ChevronRight } from "../../components/icons/index.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { isOn, readSetting, SETTINGS } from "./registry.ts";
import { subjectPath, SUBJECTS, type Subject } from "./subjects.ts";
import { t } from "../../i18n/index.ts";

/** Preferences: a row per subject, each opening its own page. */
function SubjectList() {
    const { preferences } = usePreferences();
    const isKeyOn = (key: string) => SETTINGS.some(s => s.key === key && isOn(s, readSetting(preferences, s)));
    function state(s: Subject) {
        if (s.id === "notifications") return t("{count} on", { count: s.sections.flatMap(x => x.keys).filter(isKeyOn).length });
        return s.main && !isKeyOn(s.main) ? t("Off") : null;
    }
    return (
        <Card as="section" className="profile-section">
            <ListCard flat label={t("Preferences")}>
                {SUBJECTS.map(s => (
                    <ListCardItem key={s.id} to={subjectPath(s.id)} leading={<span className="settings-subject-icon"><s.icon size={18} aria-hidden /></span>}
                        trailing={<span className="settings-subject-state">{state(s)}<ChevronRight size={18} aria-hidden /></span>}>
                        <span className="ui-row-title">{t(s.label)}</span>
                        {s.hint && <span className="ui-row-sub">{t(s.hint)}</span>}
                    </ListCardItem>
                ))}
            </ListCard>
        </Card>
    );
}

export default SubjectList;
