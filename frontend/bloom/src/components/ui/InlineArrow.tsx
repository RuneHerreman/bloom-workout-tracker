import { ArrowRight } from "../icons/index.tsx";
import {t} from "../../i18n/index.ts";

/** The arrow inside a value change ("80 → 85 kg"): an icon, never the text glyph. Reads as "to" for assistive tech. */
function InlineArrow({ size = 14 }: { size?: number }) {
    return (
        <>
            <ArrowRight size={size} className="ui-inline-arrow" aria-hidden />
            <span className="sr-only">{" "}{t("to")}{" "}</span>
        </>
    );
}

export default InlineArrow;
