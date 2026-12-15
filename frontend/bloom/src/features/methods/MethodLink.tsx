import { Link } from "react-router-dom";
import { useFeature } from "../../context/PreferencesContext.tsx";

/** The last line of an ⓘ: where the full method is. Nothing when Training science is off, as that page is off too. */
function MethodLink({ to }: { to: "one-rep-max" | "expenditure" | "readiness" | "predictions" }) {
    return useFeature("trainingScience") ? <p><Link className="widget-link" to={`/methods#${to}`}>How it's worked out</Link></p> : null;
}

export default MethodLink;
