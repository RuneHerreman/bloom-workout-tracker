import ButtonComponent from "../../../components/general/ButtonComponent.tsx";
import { useAuth } from "../../../context/AuthContext.tsx";
import {t} from "../../../i18n/index.ts";

function NavbarComponent() {
    const { isAuthenticated, isLoading } = useAuth();
    return(
        <>
            <nav id="home-navbar">
                <img src="/media/bloom_logo.png" alt="Bloom"/>
                <div id="home-navbar-links">
                    <a href="#our-mission">{t("Our Mission")}</a>
                    <a href="#features">{t("Features")}</a>
                </div>
                <div id="home-navbar-buttons">
                    {isAuthenticated ? (
                        <ButtonComponent text={t("Open app")} target="/dashboard" style="green"/>
                    ) : !isLoading && (
                        <>
                            <ButtonComponent text={t("Log In")} target={"login"} style="white"/>
                            <ButtonComponent text={t("Sign Up")} target={"signup"} style="green"/>
                        </>
                    )}
                </div>
            </nav>
        </>
    )
}

export default NavbarComponent;
