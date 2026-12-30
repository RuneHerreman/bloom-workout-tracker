import { ToggleRight } from "../icons/index.tsx";
import HeaderComponent from "./HeaderComponent.tsx";
import EmptyState from "../ui/EmptyState.tsx";
import Button from "../ui/Button.tsx";
import { settingPath } from "../../features/settings/subjects.ts";
import {t} from "../../i18n/index.ts";

/** Shown at the address of a module the user turned off: say so, and where to turn it back on. */
function ModuleOffPage({ title, setting }: { title: string; setting: string }) {
    return (
        <div className="module-off-page">
            <HeaderComponent title={title} />
            <EmptyState variant="block" icon={<ToggleRight size={20} />} action={<Button to={settingPath(setting)}>{t("Turn it on in settings")}</Button>}>
                {t("{title} is turned off. Your data is still there.", { title })}
            </EmptyState>
        </div>
    );
}

export default ModuleOffPage;
