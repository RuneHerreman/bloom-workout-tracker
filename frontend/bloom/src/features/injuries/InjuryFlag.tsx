import { Bandage } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import type { InjuryFlagData } from "./useInjuryFlags.ts";
import "./injuries.css";
import { t } from "../../i18n/index.ts";

/**
 * On an exercise an injury says to avoid (#396): which one, with a way to swap it or leave it out. Without buttons
 * (a day to read) it names the closest exercise instead.
 */
function InjuryFlag({ flag, name, onSwap, onLeaveOut }: {
    flag: InjuryFlagData | undefined;
    name: string;
    onSwap?: () => void;
    onLeaveOut?: () => void;
}) {
    if (!flag) return null;
    return (
        <div className={`injury-flag${onSwap ? " acts" : ""}`}>
            <Bandage size={16} aria-hidden />
            <span className="injury-flag-text">
                {t("Injury: {area}", { area: flag.label })}{!onSwap && flag.swap && <> · {t("try {name}", { name: flag.swap })}</>}
            </span>
            {(onLeaveOut || (onSwap && flag.swap)) && <span className="injury-flag-actions">
                {onSwap && flag.swap && <Button size="sm" variant="soft" aria-description={name} onClick={onSwap}>{t("Swap")}</Button>}
                {onLeaveOut && <Button size="sm" variant="ghost" aria-description={name} onClick={onLeaveOut}>{t("Leave out")}</Button>}
            </span>}
        </div>
    );
}

export default InjuryFlag;
