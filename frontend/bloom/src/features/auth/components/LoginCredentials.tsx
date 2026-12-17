import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
import { login } from "../api.ts";
import { useAuth } from "../../../context/AuthContext.tsx";
import type { ApiError } from "../../../assets/js/data/apiClient.ts";
import PasswordInput from "./PasswordInput.tsx";
import { t } from "../../../i18n/index.ts";

function LoginCredentials() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [errorMessage, setErrorMessage] = useState("");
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

    return(
        <section id="login" className="loginsignup-form">
            <h1>{t("Log in")}</h1>
            <p>{t("Welcome back.")}</p>
            {passwordReset && <p className="auth-notice" role="status">{t("Your password is changed. Log in with the new one.")}</p>}
            <form onSubmit={handleLogin}>
                <div>
                    <label htmlFor="email"></label>
                    <input
                        type="email"
                        id="email"
                        name="email"
                        autoComplete="username"
                        required
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={t("Email")}>
                    </input>
                </div>
                <div>
                    <label htmlFor="password"></label>
                    <PasswordInput
                        id="password"
                        autoComplete="current-password"
                        placeholder={t("Password")}
                        required
                        onChange={(e) => setPassword(e.target.value)}
                    />
                </div>
                {errorMessage && <p className="error-message" role="alert">{errorMessage}</p>}
                <div id="login-checks">
                    <Link to="/forgot-password">{t("Forgot password?")}</Link>
                </div>
                <div id="login-action">
                    <button type="submit">{t("Log In")}</button>
                    <div>
                        <p>{t("No account yet?")}</p>
                        <NavLink to="/signup">{t("Sign up")}</NavLink>
                    </div>
                </div>
            </form>
        </section>
    );
}

export default LoginCredentials;
