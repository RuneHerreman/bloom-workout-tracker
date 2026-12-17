import Button from "../../../components/general/ButtonComponent.tsx";
import {Plus} from "lucide-react";
import {t} from "../../../i18n/index.ts";

function AddExerciseButton({ onClick }: { onClick: () => void }) {
    return(
        <Button text={t("Add Exercise")} style="grey" icon={<Plus size={15}/>} onClick={onClick}/>
    )
}

export default AddExerciseButton;