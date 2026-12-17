
import {t} from "../../../i18n/index.ts";function FooterComponent() {
    return (
        <footer>
            <section>
                <img src="/media/bloom_outline.png" alt=""/>
                <article>
                    <img src="/media/bloom_logo.png" alt=""/>
                    <ul>
                        <li>{t("About Us")}</li>
                        <li><a href="#our-mission">{t("Our mission")}</a></li>
                        <li><a href="#features">{t("Features")}</a></li>
                        <li><a href="#testimonials">{t("Testimonials")}</a></li>
                    </ul>
                    <ul>
                        <li>{t("Support")}</li>
                        <li>{t("Contact")}</li>
                    </ul>
                </article>
            </section>
            <section>
                <p>{t("© 2026 Bloom. All rights reserved.")}</p>
            </section>
        </footer>
    );
}

export default FooterComponent;
