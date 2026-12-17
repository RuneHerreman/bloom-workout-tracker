
import {t} from "../../../i18n/index.ts";function FeaturesComponent() {
    return (
        <section id="features" className="general-main-section">
            <h2>{t("Features")}</h2>
            <ul>
                <li>
                    <p>{t("Create your own workout templates")}</p>
                    <p>{t("Create reusable routines with target sets, reps per set, and RIR goals for strength,")}{" "}<br/>{" "}{t("duration/distance targets for cardio")}</p>
                </li>
                <li>
                    <p>{t("Granular logging")}</p>
                    <p>{t("Track performed reps, weight per set, actual RIR; cardio duration and distance.")}{" "}<br/>{" "}{t("No limits, full history")}</p>
                </li>
                <li>
                    <p>{t("Progress analytics")}</p>
                    <p>{t("Visualize gains through dynamic charts for volume, PR progression, and set performance.")}{" "}<br/>{" "}{t("Spot weaknesses instantly, plateaus in bench? Low leg volume?")}{" "}<br/>
                        {t("Track trends over weeks/months to optimize your routine.")}</p>
                </li>
                <li>
                    <p>{t("Zero cost")}</p>
                    <p>{t("Completely free. No subscriptions. No ads.")}</p>
                </li>
            </ul>
        </section>
    );
}

export default FeaturesComponent;
