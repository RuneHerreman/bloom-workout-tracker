import { Link } from "react-router-dom";
import { ToggleRight } from "lucide-react";
import HeaderComponent from "./HeaderComponent.tsx";

/** Shown at the address of a module the user turned off: say so, and where to turn it back on. */
function ModuleOffPage({ title }: { title: string }) {
    return (
        <div className="module-off-page">
            <HeaderComponent title={title} />
            <div className="module-off">
                <ToggleRight size={28} aria-hidden />
                <p className="module-off-text">{title} is turned off. Your data is still there.</p>
                <Link to="/profile#features" className="module-off-link">Turn it on in settings</Link>
            </div>
        </div>
    );
}

export default ModuleOffPage;
