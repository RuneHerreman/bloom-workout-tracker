import Button from "../../../components/ui/Button.tsx";
import { Plus } from "../../../components/icons/index.tsx";
import {t} from "../../../i18n/index.ts";

function AddExerciseButton({ onClick }: { onClick: () => void }) {
    return(
        <Button variant="secondary" icon={<Plus size={15}/>} onClick={onClick}>{t("Add Exercise")}</Button>
    )
}

export default AddExerciseButton;