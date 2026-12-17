import { useNavigate } from "react-router-dom";
import SignupCredentials from "./components/SignupCredentials.tsx";
import "./auth.css";
import {t} from "../../i18n/index.ts";

const SignUpPage = () => {
    const navigate = useNavigate();
    return(
        <main className="login-page">
            <section>
                <img onClick={() => navigate("/")} className="logo" src="/media/bloom_logo.png" alt={t("logo")}/>
                <SignupCredentials/>
            </section>
            <div className="showcase-image"/>
        </main>
    );
}

export default SignUpPage;
