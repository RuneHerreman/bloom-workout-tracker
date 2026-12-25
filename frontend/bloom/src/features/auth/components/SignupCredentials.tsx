import { Link, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { register, updateSex, type Sex } from "../api.ts";
import { useAuth } from "../../../context/AuthContext.tsx";
import type { ApiError } from "../../../assets/js/data/apiClient.ts";
import AuthShell from "./AuthShell.tsx";
import Button from "../../../components/ui/Button.tsx";
import Field, { FieldGrid } from "../../../components/ui/Field.tsx";
import Input from "../../../components/ui/Input.tsx";
import PasswordInput from "../../../components/ui/PasswordInput.tsx";
import Select from "../../../components/ui/Select.tsx";
import { t } from "../../../i18n/index.ts";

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
            setErrorMessage(t("Passwords do not match"));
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
            setErrorMessage(t("Enter your date of birth as DD/MM/YYYY"));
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
            setErrorMessage(apiError.error || t("Registration failed"));
        }
    };

    const handleNextStep = (e: React.FormEvent) => {
        e.preventDefault();
        if (checkPasswordMatch()) {
            setStep(2);
        }
    };

    if (step === 1) return (
        <AuthShell title={t("Sign up")}>
            <p>{t("Track your training, food and health in one place.")}</p>
            <form onSubmit={handleNextStep}>
                <Field label={t("Email")}>
                    <Input type="email" name="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
                </Field>
                <Field label={t("Password")}>
                    <PasswordInput name="password" autoComplete="new-password" required value={password} onChange={e => setPassword(e.target.value)} />
                </Field>
                <Field label={t("Repeat password")} error={errorMessage}>
                    <PasswordInput name="password-check" autoComplete="new-password" required value={passwordAgain} onChange={e => setPasswordAgain(e.target.value)} />
                </Field>
                <Button type="submit" variant="primary" block>{t("Sign up")}</Button>
                <p className="auth-switch">{t("Already have an account?")}{" "}<Link to="/login">{t("Log in")}</Link></p>
            </form>
        </AuthShell>
    );

    return (
        <AuthShell key="about" title={t("Tell us about yourself")}>
            <p>{t("Used for your calorie targets and charts. You can change it later.")}</p>
            <form onSubmit={handleSignUp}>
                <FieldGrid>
                    <Field label={t("First name")}><Input maxLength={100} required value={firstName} onChange={e => setFirstName(e.target.value)} /></Field>
                    <Field label={t("Last name")}><Input maxLength={100} required value={lastName} onChange={e => setLastName(e.target.value)} /></Field>
                </FieldGrid>
                <Field label={t("Username")}><Input autoComplete="nickname" maxLength={50} required value={username} onChange={e => setUsername(e.target.value)} /></Field>
                <FieldGrid>
                    <Field label={t("Weight")}><Input type="number" suffix="kg" min="0" max="500" step="0.1" required onChange={e => setWeight(Number(e.target.value))} /></Field>
                    <Field label={t("Height")}><Input type="number" suffix="cm" min="0" max="300" required onChange={e => setHeight(Number(e.target.value))} /></Field>
                </FieldGrid>
                <Field label={t("How many days per week do you want to exercise?")}>
                    <Input type="number" min="0" max="7" required onChange={e => setActiveDays(Number(e.target.value))} />
                </Field>
                <Field label={t("Date of birth")}>
                    <Input inputMode="numeric" autoComplete="bday" placeholder={t("DD/MM/YYYY")} maxLength={10} required value={birthText}
                        onChange={e => {
                            const text = e.target.value.replace(/[^\d/.-]/g, "");
                            setBirthText(text);
                            setBirthDate(parseBirthDate(text));
                        }} />
                </Field>
                <Field label={t("Sex")}>
                    <Select value={sex} onChange={v => setSex(v as Sex | "")}
                        options={[{ value: "", label: t("Prefer not to say") }, { value: "Male", label: t("Male") }, { value: "Female", label: t("Female") }]} />
                </Field>
                {errorMessage && <p className="ui-field-hint error" role="alert">{errorMessage}</p>}
                <Button type="submit" variant="primary" block>{t("Continue")}</Button>
            </form>
        </AuthShell>
    );
}

export default SignupCredentials;
