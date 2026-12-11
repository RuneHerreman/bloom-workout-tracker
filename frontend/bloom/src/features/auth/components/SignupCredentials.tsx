import { NavLink, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { register, updateSex, type Sex } from "../api.ts";
import { useAuth } from "../../../context/AuthContext.tsx";
import type { ApiError } from "../../../assets/js/data/apiClient.ts";
import PasswordInput from "./PasswordInput.tsx";

/** "31/12/1990" (or . or -) to "1990-12-31"; empty when it isn't a real past date. */
function parseBirthDate(text: string): string {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text.trim());
    if (!m) return "";
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const date = new Date(Date.UTC(y, mo - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return "";
    if (date > new Date() || y < 1900) return "";
    return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function SignupCredentials() {
    const [step, setStep] = useState(1);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [passwordAgain, setPasswordAgain] = useState("");
    const [errorMessage, setErrorMessage] = useState("");
    const [username, setUsername] = useState("");
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [height, setHeight] = useState(0);
    const [weight, setWeight] = useState(0);
    const [activeDays, setActiveDays] = useState(0);
    const [birthDate, setBirthDate] = useState("");
    const [birthText, setBirthText] = useState("");
    const [sex, setSex] = useState<Sex | "">("");
    const { markAuthenticated } = useAuth();
    const navigate = useNavigate();

    const checkPasswordMatch = useCallback(() => {
        if (password !== passwordAgain) {
            setErrorMessage("Passwords do not match");
            return false;
        }
        setErrorMessage("");
        return true;
    }, [password, passwordAgain]);

    useEffect(() => {
        const timeoutId = setTimeout(() => {
            checkPasswordMatch();
        }, 300);
        return () => clearTimeout(timeoutId);
    }, [checkPasswordMatch]);

    const handleSignUp = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!checkPasswordMatch()) return;
        if (!birthDate) {
            setErrorMessage("Enter your date of birth as DD/MM/YYYY");
            return;
        }
        try {
            await register(email, password, height, weight, username, firstName, lastName, activeDays, birthDate);
            if (sex) {
                try { await updateSex(sex); } catch { /* optional; can be set later in the profile */ }
            }
            markAuthenticated();
            navigate("/dashboard");
        } catch (error) {
            const apiError = error as ApiError;
            setErrorMessage(apiError.error || "Registration failed");
        }
    };

    const handleNextStep = (e: React.FormEvent) => {
        e.preventDefault();
        if (checkPasswordMatch()) {
            setStep(2);
        }
    };

    return(
        <>
            {step === 1 && (
                <section id="login" className="loginsignup-form">
                    <h1>Sign up</h1>
                    <p>Join thousands tracking strength and cardio gains. <br/> Create account in 30 seconds.</p>
                    <form onSubmit={handleNextStep}>
                        <div>
                            <label htmlFor="email"></label>
                            <input
                                type="email"
                                id="email"
                                name="email"
                                autoComplete="username"
                                placeholder="Email"
                                value={email}
                                required
                                onChange={(e) => setEmail(e.target.value)}>
                            </input>
                        </div>
                        <div>
                            <label htmlFor="password"></label>
                            <PasswordInput
                                id="password"
                                autoComplete="new-password"
                                placeholder="Password"
                                value={password}
                                required
                                onChange={(e) => setPassword(e.target.value)}
                            />
                        </div>
                        <div>
                            <label htmlFor="password-check"></label>
                            <PasswordInput
                                id="password-check"
                                autoComplete="new-password"
                                placeholder="Repeat password"
                                value={passwordAgain}
                                required
                                onChange={(e) => setPasswordAgain(e.target.value)}
                            />
                        </div>
                        {errorMessage && (
                            <p className="error-message">{errorMessage}</p>
                        )}
                        <div id="login-action">
                            <button type="submit">Sign up</button>
                            <div>
                                <p>Already have an account?</p>
                                <NavLink to="/login">Log in</NavLink>
                            </div>
                        </div>
                    </form>
                </section>
            )}

            {step === 2 && (
                <section id="onboarding" className="loginsignup-form">
                    <h1>Tell us about yourself</h1>
                    <p>Help us personalize your Bloom experience. See personalised graphs showing your performance</p>
                    <form onSubmit={handleSignUp}>
                        <div>
                            <div>
                                <label htmlFor="firstName">First name</label>
                                <input
                                    type="text"
                                    id="firstName"
                                    placeholder="First name"
                                    maxLength={100}
                                    required
                                    onChange={(e) => setFirstName(e.target.value)}>
                                </input>
                            </div>
                            <div>
                                <label htmlFor="lastName">Last name</label>
                                <input
                                    type="text"
                                    id="lastName"
                                    placeholder="Last name"
                                    maxLength={100}
                                    required
                                    onChange={(e) => setLastName(e.target.value)}>
                                </input>
                            </div>
                        </div>
                        <div>
                            <label htmlFor="username">What do you want to be called?</label>
                            <input
                                type="text"
                                id="username"
                                autoComplete="nickname"
                                placeholder="Username"
                                maxLength={50}
                                required
                                onChange={(e) => setUsername(e.target.value)}>
                            </input>
                        </div>
                        <div>
                            <div>
                                <label htmlFor="weight">Your weight? (kg)</label>
                                <input
                                    type="number"
                                    id="weight"
                                    placeholder="Weight (kg)"
                                    min="0"
                                    max="500"
                                    step="0.1"
                                    required
                                    onChange={(e) => setWeight(Number(e.target.value))}>
                                </input>
                            </div>
                            <div>
                                <label htmlFor="height">Your height? (cm)</label>
                                <input
                                    type="number"
                                    id="height"
                                    placeholder="Height (cm)"
                                    min="0"
                                    max="300"
                                    required
                                    onChange={(e) => setHeight(Number(e.target.value))}>
                                </input>
                            </div>
                        </div>
                        <div>
                            <label htmlFor="activeDays">How many days per week do you want to exercise?</label>
                            <input
                                type="number"
                                id="activeDays"
                                placeholder="Days per week"
                                min="0"
                                max="7"
                                required
                                onChange={(e) => setActiveDays(Number(e.target.value))}>
                            </input>
                        </div>
                        <div>
                            <label htmlFor="birthDate">Date of birth</label>
                            <input
                                type="text"
                                id="birthDate"
                                inputMode="numeric"
                                autoComplete="bday"
                                placeholder="DD/MM/YYYY"
                                maxLength={10}
                                required
                                value={birthText}
                                onChange={(e) => {
                                    const text = e.target.value.replace(/[^\d/.-]/g, "");
                                    setBirthText(text);
                                    setBirthDate(parseBirthDate(text));
                                }} />
                        </div>
                        <div>
                            <label htmlFor="sex">Sex</label>
                            <select id="sex" value={sex} onChange={(e) => setSex(e.target.value as Sex | "")}>
                                <option value="">Prefer not to say</option>
                                <option value="Male">Male</option>
                                <option value="Female">Female</option>
                            </select>
                        </div>
                        <p className="error-message">{errorMessage}</p>
                        <div id="login-action">
                            <button type="submit">Continue</button>
                        </div>
                    </form>
                </section>
            )}
        </>
    );
}

export default SignupCredentials;
