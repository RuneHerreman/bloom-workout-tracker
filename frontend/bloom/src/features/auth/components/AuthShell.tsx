import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "../../../components/icons/index.tsx";
import Button from "../../../components/ui/Button.tsx";
import { DarkModeProvider } from "../../../context/DarkModeContext.tsx";
import "../auth.css";
import { t } from "../../../i18n/index.ts";

interface AuthShellProps {
    title: string;
    children: ReactNode;
    /** One screen of several: how far along, and the way back. The form then keeps its place from screen to screen. */
    step?: { at: number; of: number; onBack?: () => void };
}

/** A page outside the app around a form: logo, one column, the picture next to it on wide screens. */
function AuthShell({ title, children, step }: AuthShellProps) {
    // The next question replaces this one in place: start reading (and tabbing) from its title.
    const heading = useRef<HTMLHeadingElement>(null);
    const shown = useRef(step && step.at > 1 ? "" : title);
    useEffect(() => {
        if (shown.current === title) return;
        shown.current = title;
        heading.current?.focus();
    }, [title]);
    return (
        <DarkModeProvider>
        <main className={`login-page${step ? " stepped" : ""}`}>
            <section>
                <Link to="/" className="logo"><img src="/media/bloom_logo.png" alt="Bloom" /></Link>
                <section className="loginsignup-form">
                    {step && (
                        <div className="auth-step">
                            {step.onBack && <Button variant="ghost" size="sm" iconOnly icon={<ArrowLeft aria-hidden />} label={t("Back")} onClick={step.onBack} />}
                            <div className="auth-progress" role="progressbar" aria-label={t("Step {at} of {of}", { at: step.at, of: step.of })} aria-valuemin={0} aria-valuemax={step.of} aria-valuenow={step.at}>
                                <span style={{ width: `${(step.at / step.of) * 100}%` }} />
                            </div>
                        </div>
                    )}
                    <h1 ref={heading} tabIndex={-1}>{title}</h1>
                    {children}
                </section>
            </section>
            <div className="showcase-image"/>
        </main>
        </DarkModeProvider>
    );
}

export default AuthShell;
