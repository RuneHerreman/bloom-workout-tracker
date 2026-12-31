import Button from "../../../components/ui/Button.tsx";
import { useAuth } from "../../../context/AuthContext.tsx";
import { useRegistrationOpen } from "../../auth/useRegistrationOpen.ts";
import {t} from "../../../i18n/index.ts";

function NavbarComponent() {
    const { isAuthenticated, isLoading } = useAuth();
    const registrationOpen = useRegistrationOpen();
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
                        <Button variant="primary" to="/dashboard">{t("Open app")}</Button>
                    ) : !isLoading && (
                        <>
                            <Button variant={registrationOpen ? "secondary" : "primary"} to="login">{t("Log In")}</Button>
                            {registrationOpen && <Button variant="primary" to="signup">{t("Sign Up")}</Button>}
                        </>
                    )}
                </div>
            </nav>
        </>
    )
}

export default NavbarComponent;
