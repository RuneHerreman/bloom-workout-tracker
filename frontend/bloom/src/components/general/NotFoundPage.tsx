import { SearchX } from "../icons/index.tsx";
import HeaderComponent from "./HeaderComponent.tsx";
import EmptyState from "../ui/EmptyState.tsx";
import Button from "../ui/Button.tsx";
import {t} from "../../i18n/index.ts";

/** An address inside the app that no page answers: say so, with the way back. */
function NotFoundPage() {
    return (
        <div className="module-off-page">
            <HeaderComponent title={t("Not found")} />
            <EmptyState variant="block" icon={<SearchX size={20} />} action={<Button to="/dashboard">{t("Go to the dashboard")}</Button>}>
                {t("This page doesn't exist. The link may be old, or the page moved.")}
            </EmptyState>
        </div>
    );
}

export default NotFoundPage;
