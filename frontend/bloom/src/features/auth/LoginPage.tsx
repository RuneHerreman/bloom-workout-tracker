import { useNavigate } from "react-router-dom";
import LoginCredentials from "./components/LoginCredentials.tsx";
import "./auth.css";
import {t} from "../../i18n/index.ts";

const LoginPage = () => {
    const navigate = useNavigate();
    return(
        <main className="login-page">
            <section>
                <img onClick={() => navigate("/")} className="logo" src="/media/bloom_logo.png" alt={t("logo")}/>
                <LoginCredentials/>
            </section>
            <div className="showcase-image"/>
        </main>
    );
}

export default LoginPage;
