import { Navigate, useParams } from "react-router-dom";

/** `/food/recipes/:id`, `/food/meals/new`: links to the editor, which is a step of the add sheet. */
function EditorLink() {
    const { kind, id = "new" } = useParams();
    return <Navigate to={kind === "recipes" || kind === "meals" ? `/food?library=${kind}&edit=${encodeURIComponent(id)}` : "/food"} replace />;
}

export default EditorLink;
