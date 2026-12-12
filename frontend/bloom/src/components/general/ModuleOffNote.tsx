import { ToggleRight } from "lucide-react";
import Card from "../ui/Card.tsx";
import CardHeader from "../ui/CardHeader.tsx";
import EmptyState from "../ui/EmptyState.tsx";
import Button from "../ui/Button.tsx";

/** The in-page version of ModuleOffPage: a section whose module is off says so, and where to turn it back on. */
function ModuleOffNote({ title, module }: { title: string; module: string }) {
    return (
        <Card as="section" className="profile-section" id="module-off">
            <CardHeader title={title} />
            <EmptyState icon={<ToggleRight size={18} />} action={<Button size="sm" to="/profile/preferences">Turn it on</Button>}>
                {module} is off. Your settings are kept.
            </EmptyState>
        </Card>
    );
}

export default ModuleOffNote;
