
import {t} from "../../../i18n/index.ts";function HeaderComponent() {
    return (
        <header id="home-header">
            <h1>{t("Lift Track Eat Repeat.")}</h1>
            <div id="discover">
                <img src="/media/arrow_down.png" alt={t("arrow down")}/>
                <p>{t("DISCOVER")}</p>
            </div>
        </header>
    );
}

export default HeaderComponent;
