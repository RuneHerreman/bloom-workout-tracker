import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import "../auth.css";
import {t} from "../../../i18n/index.ts";

/** The signed-out page around a form: logo, one column, the picture next to it on wide screens. */
function AuthShell({ title, children }: { title: string; children: ReactNode }) {
    const navigate = useNavigate();
    return (
        <main className="login-page">
            <section>
                <img onClick={() => navigate("/")} className="logo" src="/media/bloom_logo.png" alt={t("logo")}/>
                <section className="loginsignup-form">
                    <h1>{title}</h1>
                    {children}
                </section>
            </section>
            <div className="showcase-image"/>
        </main>
    );
}

export default AuthShell;
