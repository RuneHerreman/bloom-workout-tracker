import Button from "../../../components/ui/Button.tsx";
import Card from "../../../components/ui/Card.tsx";
import { Plus } from "../../../components/icons/index.tsx";
import type { Preferences } from "../../settings/types.ts";
import { trains } from "../../welcome/tracks.ts";
import { t } from "../../../i18n/index.ts";

/** The one thing to do next on an account with nothing in it: train, eat, or connect what measures you. */
function FirstStep({ modules, onLog }: { modules: Preferences["modules"]; onLog: () => void }) {
    const step = trains(modules) || (!modules.nutrition && !modules.healthData)
        ? { title: t("Log your first workout"), go: <Button variant="primary" icon={<Plus aria-hidden />} onClick={onLog}>{t("Log workout")}</Button>, other: <Button variant="ghost" to="/templates">{t("Make a template")}</Button> }
        : modules.nutrition
            ? { title: t("Log your first meal"), go: <Button variant="primary" icon={<Plus aria-hidden />} to="/food">{t("Log food")}</Button>, other: <Button variant="ghost" to="/tools/macro-calculator">{t("Work out a target")}</Button> }
            : { title: t("Connect an app"), go: <Button variant="primary" to="/profile/connections">{t("Connect")}</Button>, other: null };
    return (
        <Card className="dash-first">
            <h2>{step.title}</h2>
            <p>{t("Your numbers show up here after that.")}</p>
            <div className="dash-first-actions">{step.go}{step.other}</div>
        </Card>
    );
}

export default FirstStep;
