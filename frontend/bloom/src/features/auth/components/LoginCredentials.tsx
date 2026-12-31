import { Link, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
import { login } from "../api.ts";
import { useRegistrationOpen } from "../useRegistrationOpen.ts";
import { useAuth } from "../../../context/AuthContext.tsx";
import type { ApiError } from "../../../assets/js/data/apiClient.ts";
import AuthShell from "./AuthShell.tsx";
import Button from "../../../components/ui/Button.tsx";
import Field from "../../../components/ui/Field.tsx";
import Input from "../../../components/ui/Input.tsx";
import PasswordInput from "../../../components/ui/PasswordInput.tsx";
import { t } from "../../../i18n/index.ts";

function LoginCredentials() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [errorMessage, setErrorMessage] = useState("");
    const registrationOpen = useRegistrationOpen();
    const { markAuthenticated } = useAuth();
    const navigate = useNavigate();
    const passwordReset = (useLocation().state as { passwordReset?: boolean } | null)?.passwordReset === true;

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            await login(email, password);
            markAuthenticated();
            navigate("/dashboard");
        } catch (err) {
            const apiError = err as ApiError;
            setErrorMessage(apiError.error || t("Login failed"));
        }
    };

    return (
        <AuthShell title={t("Log in")}>
            <p>{t("Welcome back.")}</p>
            {passwordReset && <p className="auth-notice" role="status">{t("Your password is changed. Log in with the new one.")}</p>}
            <form onSubmit={handleLogin}>
                <Field label={t("Email")}>
                    <Input type="email" name="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
                </Field>
                <Field label={t("Password")}>
                    <PasswordInput name="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
                </Field>
                <Link className="auth-forgot" to="/forgot-password">{t("Forgot password?")}</Link>
                {errorMessage && <p className="ui-field-hint error" role="alert">{errorMessage}</p>}
                <Button type="submit" variant="primary" block>{t("Log in")}</Button>
                {registrationOpen && <p className="auth-switch">{t("No account yet?")}{" "}<Link to="/signup">{t("Sign up")}</Link></p>}
            </form>
        </AuthShell>
    );
}

export default LoginCredentials;
