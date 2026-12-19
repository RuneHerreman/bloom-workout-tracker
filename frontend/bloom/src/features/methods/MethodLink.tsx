import { Link } from "react-router-dom";
import { useFeature } from "../../context/PreferencesContext.tsx";
import {t} from "../../i18n/index.ts";

/** The last line of an ⓘ: where the full method is. Nothing when Training science is off, as that page is off too. */
function MethodLink({ to }: { to: "one-rep-max" | "expenditure" | "what-if" | "energy-balance" | "readiness" | "predictions" | "critical-speed" | "sleep-timing" }) {
    return useFeature("trainingScience") ? <p><Link className="widget-link" to={`/methods#${to}`}>{t("How it's worked out")}</Link></p> : null;
}

export default MethodLink;
