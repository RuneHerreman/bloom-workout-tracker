import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { canResetByEmail, requestPasswordReset } from "./api.ts";
import type { ApiError } from "../../assets/js/data/apiClient.ts";
import AuthShell from "./components/AuthShell.tsx";
import Button from "../../components/ui/Button.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import { t } from "../../i18n/index.ts";

const BackToLogin = () => <p className="auth-switch"><Link to="/login">{t("Back to log in")}</Link></p>;

function ForgotPasswordPage() {
    // null until known; the form shows meanwhile, as most people get to use it.
    const [byEmail, setByEmail] = useState<boolean | null>(null);
    const [email, setEmail] = useState("");
    const [sentTo, setSentTo] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        // Can't tell? Then the form stays, and sending it says what's wrong.
        canResetByEmail().then(setByEmail, () => {});
    }, []);

    const send = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
            await requestPasswordReset(email);
            setSentTo(email);
        } catch (err) {
            setError((err as ApiError).error ?? t("Couldn't send the link. Try again."));
        } finally {
            setBusy(false);
        }
    };

    if (byEmail === false) {
        return (
            <AuthShell title={t("Forgot your password?")}>
                <p>{t("This Bloom can't send email. Ask whoever runs it for a reset link.")}</p>
                <details className="auth-help">
                    <summary>{t("Do you run it yourself?")}</summary>
                    <p>{t("Make a link on the server, from the folder with Bloom's docker-compose.yml:")}</p>
                    <pre><code>docker compose exec bloom-api dotnet Bloom.Main.dll reset-password you@example.com</code></pre>
                </details>
                <BackToLogin />
            </AuthShell>
        );
    }

    if (sentTo) {
        return (
            <AuthShell title={t("Check your email")}>
                <p role="status">{t("If {email} has an account, a link to choose a new password is on its way. It works once, for an hour.", { email: sentTo })}</p>
                <p>{t("Nothing there after a few minutes? Look in your spam folder.")}</p>
                <BackToLogin />
            </AuthShell>
        );
    }

    return (
        <AuthShell title={t("Forgot your password?")}>
            <p>{t("We'll email you a link to choose a new one.")}</p>
            <form onSubmit={send}>
                <Field label={t("Email")} error={error}>
                    <Input type="email" name="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
                </Field>
                <Button type="submit" variant="primary" block busy={busy}>{busy ? t("Sending…") : t("Send reset link")}</Button>
                <BackToLogin />
            </form>
        </AuthShell>
    );
}

export default ForgotPasswordPage;
