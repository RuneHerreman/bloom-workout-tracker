import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import { register } from "../api.ts";
import { useRegistrationOpen } from "../useRegistrationOpen.ts";
import { useAuth } from "../../../context/AuthContext.tsx";
import type { ApiError } from "../../../assets/js/data/apiClient.ts";
import AuthShell from "./AuthShell.tsx";
import Button from "../../../components/ui/Button.tsx";
import Field from "../../../components/ui/Field.tsx";
import Input from "../../../components/ui/Input.tsx";
import PasswordInput from "../../../components/ui/PasswordInput.tsx";
import { t } from "../../../i18n/index.ts";

const MIN_PASSWORD = 8;
const EMAIL = /^\S+@\S+\.\S+$/;

/** The account, and nothing else: it's made here, so a taken email shows here. The questions after it (/welcome) can be skipped. */
function SignupCredentials() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
    const [busy, setBusy] = useState(false);
    const open = useRegistrationOpen();
    const { markAuthenticated } = useAuth();
    const navigate = useNavigate();

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (busy) return;
        const wrong = {
            email: EMAIL.test(email.trim()) ? undefined : t("Enter your email address"),
            password: password.length >= MIN_PASSWORD ? undefined : t("Use at least 8 characters"),
        };
        setErrors(wrong);
        if (wrong.email || wrong.password) return;
        setBusy(true);
        try {
            await register(email.trim(), password);
            markAuthenticated();
            navigate("/welcome", { replace: true });
        } catch (err) {
            const { status, error } = err as ApiError;
            setErrors(status === 409 ? { email: t("This email already has an account") } : { form: status === 403 ? t("Sign-up is closed") : error || t("Registration failed") });
            setBusy(false);
        }
    }

    if (!open) {
        return (
            <AuthShell title={t("Sign-up is closed")}>
                <p>{t("Ask whoever runs this Bloom for an account.")}</p>
                <p className="auth-switch">{t("Already have an account?")}{" "}<Link to="/login">{t("Log in")}</Link></p>
            </AuthShell>
        );
    }

    return (
        <AuthShell title={t("Create your account")} step={{ at: 1, of: 4 }}>
            <form className="auth-first" onSubmit={submit} noValidate>
                <Field label={t("Email")} error={errors.email}>
                    <Input type="email" name="email" autoComplete="username" autoFocus value={email} onChange={e => { setEmail(e.target.value); setErrors(prev => ({ ...prev, email: undefined })); }} />
                </Field>
                <Field label={t("Password")} hint={t("At least 8 characters")} error={errors.password}>
                    <PasswordInput name="password" autoComplete="new-password" value={password} onChange={e => { setPassword(e.target.value); setErrors(prev => ({ ...prev, password: undefined })); }} />
                </Field>
                {errors.form && <p className="ui-field-hint error" role="alert">{errors.form}</p>}
                <div className="auth-actions">
                    <Button type="submit" variant="primary" busy={busy}>{t("Continue")}</Button>
                    <p className="auth-switch">{t("Already have an account?")}{" "}<Link to="/login">{t("Log in")}</Link></p>
                </div>
            </form>
        </AuthShell>
    );
}

export default SignupCredentials;
