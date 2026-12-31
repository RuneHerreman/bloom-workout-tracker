import type { RefObject } from "react";
import Sheet from "../../components/ui/Sheet.tsx";
import type { InjuryData } from "./api.ts";
import InjuryForm from "./InjuryForm.tsx";
import { injuryName } from "./injuries.ts";
import { t } from "../../i18n/index.ts";

/** An injury in a popup of its own, to change it or, with `healed`, to end it. */
function InjurySheet({ anchor, injury, healed, onClose }: { anchor: RefObject<HTMLElement | null>; injury: InjuryData; healed?: boolean; onClose: () => void }) {
    return (
        <Sheet title={healed ? injuryName(injury) : t("Injury")} anchor={anchor} width={healed ? 19 : 27} onClose={onClose}>
            <InjuryForm injury={injury} healed={healed} onClose={onClose} />
        </Sheet>
    );
}

export default InjurySheet;
