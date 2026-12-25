import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { unsubscribeFromRecapEmails } from "./api.ts";
import type { ApiError } from "../../assets/js/data/apiClient.ts";
import AuthShell from "./components/AuthShell.tsx";
import Button from "../../components/ui/Button.tsx";
import { t } from "../../i18n/index.ts";

/**
 * Where "Stop recap emails" leads. It asks for a press first: mail scanners open links, and that must not switch
 * anything off. The token is the fragment, which the browser never sends to a server by itself.
 */
function UnsubscribePage() {
    const token = useLocation().hash.slice(1);
    const [state, setState] = useState<"ask" | "busy" | "done">("ask");
    const [error, setError] = useState(token ? "" : t("This link doesn't work."));

    const stop = async (e: React.FormEvent) => {
        e.preventDefault();
        setState("busy");
        setError("");
        try {
            await unsubscribeFromRecapEmails(token);
            setState("done");
        } catch (err) {
            setError((err as ApiError).error ?? t("Couldn't switch the emails off. Try again."));
            setState("ask");
        }
    };

    return (
        <AuthShell title={state === "done" ? t("Recap emails are off") : t("Stop recap emails?")}>
            <p>{state === "done"
                ? t("You can switch them on again in your settings.")
                : t("This stops the weekly and monthly recap emails.")}</p>
            <form onSubmit={stop}>
                {error && <p className="ui-field-hint error" role="alert">{error}</p>}
                {state !== "done" && token && <Button type="submit" variant="primary" block busy={state === "busy"}>{t("Stop recap emails")}</Button>}
                <p className="auth-switch"><Link to="/">{t("Go to Bloom")}</Link></p>
            </form>
        </AuthShell>
    );
}

export default UnsubscribePage;
