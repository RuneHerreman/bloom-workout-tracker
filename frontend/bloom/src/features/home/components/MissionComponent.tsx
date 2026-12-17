
import {t} from "../../../i18n/index.ts";function MissionComponent() {
    return (
        <section className="general-main-section" id="our-mission">
            <h2>{t("Our Mission")}</h2>
            <p>
                {t("Bloom Workout Tracker is dedicated to revolutionizing fitness tracking  through a streamlined, subscription-free platform that prioritizes  simplicity and reliability. We eliminate unnecessary complexity and  premium barriers, providing universal access to precise exercise logging for both weight training and cardio activities.")}
            </p>
            <p>
                {t("Our commitment is to  deliver intuitive tools that empower users to monitor progress  effectively, fostering consistent fitness improvement without  distraction or additional costs. At Bloom, we believe that effective  workout tracking should be accessible to all, functional from day one,  and built to support your fitness journey long-term.")}
            </p>
        </section>
    );
}

export default MissionComponent;
