import { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { isResetLinkUsable, resetPassword } from "./api.ts";
import type { ApiError } from "../../assets/js/data/apiClient.ts";
import AuthShell from "./components/AuthShell.tsx";
import PasswordInput from "./components/PasswordInput.tsx";
import { t } from "../../i18n/index.ts";

const MIN_LENGTH = 8;

/** Where a reset link leads. Its secret is the fragment, which the browser never sends to a server by itself. */
function ResetPasswordPage() {
    const token = useLocation().hash.slice(1);
    // Keyed, so opening another link in the same tab starts over.
    return token ? <ChoosePassword key={token} token={token} /> : <LinkNotUsable />;
}

function LinkNotUsable() {
    return (
        <AuthShell title={t("This link doesn't work any more")}>
            <p>{t("A reset link works once, for an hour, and a newer one replaces it.")}</p>
            <div id="login-action">
                <div><NavLink to="/forgot-password">{t("Get a new link")}</NavLink></div>
            </div>
        </AuthShell>
    );
}

function ChoosePassword({ token }: { token: string }) {
    const navigate = useNavigate();
    const [usable, setUsable] = useState(true);
    const [password, setPassword] = useState("");
    const [again, setAgain] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let mounted = true;
        // Can't check? The form stays: saving checks it again.
        isResetLinkUsable(token).then(ok => { if (mounted) setUsable(ok); }, () => {});
        return () => { mounted = false; };
    }, [token]);

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        if (password.length < MIN_LENGTH) return setError(t("Use at least {count} characters.", { count: MIN_LENGTH }));
        if (password !== again) return setError(t("Passwords do not match"));
        setBusy(true);
        setError("");
        try {
            await resetPassword(token, password);
            navigate("/login", { replace: true, state: { passwordReset: true } });
        } catch (err) {
            const apiError = err as ApiError;
            if (apiError.status === 410) setUsable(false);
            else setError(apiError.error ?? t("Couldn't change your password. Try again."));
            setBusy(false);
        }
    };

    if (!usable) return <LinkNotUsable />;
    return (
        <AuthShell title={t("Choose a new password")}>
            <p>{t("Use at least {count} characters. Other devices will have to log in again.", { count: MIN_LENGTH })}</p>
            <form onSubmit={save}>
                <PasswordInput id="new-password" autoComplete="new-password" placeholder={t("New password")} required
                               value={password} onChange={e => setPassword(e.target.value)} />
                <PasswordInput id="new-password-again" autoComplete="new-password" placeholder={t("Repeat password")} required
                               value={again} onChange={e => setAgain(e.target.value)} />
                {error && <p className="error-message" role="alert">{error}</p>}
                <div id="login-action">
                    <button type="submit" disabled={busy}>{busy ? t("Saving…") : t("Change password")}</button>
                </div>
            </form>
        </AuthShell>
    );
}

export default ResetPasswordPage;
