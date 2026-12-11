import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
import { login } from "../api.ts";
import { useAuth } from "../../../context/AuthContext.tsx";
import type { ApiError } from "../../../assets/js/data/apiClient.ts";
import PasswordInput from "./PasswordInput.tsx";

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
            setErrorMessage(apiError.error || "Login failed");
        }
    };

    return(
        <section id="login" className="loginsignup-form">
            <h1>Log in</h1>
            <p>Log into your account to start saving your progress and sync on other devices</p>
            {passwordReset && <p className="auth-notice" role="status">Your password is changed. Log in with the new one.</p>}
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
                        placeholder="Email">
                    </input>
                </div>
                <div>
                    <label htmlFor="password"></label>
                    <PasswordInput
                        id="password"
                        autoComplete="current-password"
                        placeholder="Password"
                        required
                        onChange={(e) => setPassword(e.target.value)}
                    />
                </div>
                {errorMessage && <p className="error-message" role="alert">{errorMessage}</p>}
                <div id="login-checks">
                    <Link to="/forgot-password">Forgot password?</Link>
                </div>
                <div id="login-action">
                    <button type="submit">Log In</button>
                    <div>
                        <p>Dont have an account yet?</p>
                        <NavLink to="/signup">Sign up!</NavLink>
                    </div>
                </div>
            </form>
        </section>
    );
}

export default LoginCredentials;
