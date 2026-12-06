import { Link } from "react-router-dom";
import { ToggleRight } from "lucide-react";

/** The in-page version of ModuleOffPage: a section whose module is off says so, and where to turn it back on. */
function ModuleOffNote({ title, module }: { title: string; module: string }) {
    return (
        <section className="profile-section" id="module-off">
            <div className="profile-section-head"><h2 className="profile-section-title">{title}</h2></div>
            <div className="module-off">
                <ToggleRight size={28} aria-hidden />
                <p className="module-off-text">{module} is turned off, so {title.toLowerCase()} are hidden. Your settings are kept.</p>
                <Link to="/profile/features" className="module-off-link">Turn it on in settings</Link>
            </div>
        </section>
    );
}

export default ModuleOffNote;
