
import {t} from "../../../i18n/index.ts";function ExerciseTypeImageComponent() {
    return (
        <section id="exercise-type-image-section">
            <div id="cardio-image"><p>{t("Cardio")}</p></div>
            <div id="plyo-image"><p>{t("Plyo")}</p></div>
            <div id="strength-image"><p>{t("Strength")}</p></div>
        </section>
    );
}

export default ExerciseTypeImageComponent;
