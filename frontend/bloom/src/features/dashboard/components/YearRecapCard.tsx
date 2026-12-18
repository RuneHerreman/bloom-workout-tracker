import { useState } from "react";
import { X } from "../../../components/icons/index.tsx";
import Card from "../../../components/ui/Card.tsx";
import Button from "../../../components/ui/Button.tsx";
import { isRecapSeason, recapYear } from "../../year/api.ts";
import {t} from "../../../i18n/index.ts";

const STORE = "bloom.yearRecapHidden";
const hiddenYear = () => { try { return localStorage.getItem(STORE); } catch { return null; } };

/** Mid-December to mid-January: a way into the year in review. Closing it hides it on this device until next year's. */
function YearRecapCard({ now }: { now: Date }) {
    const year = recapYear(now);
    const [hidden, setHidden] = useState(() => hiddenYear() === String(year));
    if (hidden || !isRecapSeason(now)) return null;

    function hide() {
        setHidden(true);
        try { localStorage.setItem(STORE, String(year)); } catch { /* private mode: hidden until the next visit */ }
    }

    return (
        <Card className="dash-prompt">
            <p className="dash-prompt-title">{t("Your {year} in review", { year })}</p>
            <div className="dash-recap-actions">
                <Button variant="soft" to={`/year/${year}`}>{t("Look back")}</Button>
                <Button variant="ghost" iconOnly icon={<X size={16} />} label={t("Hide")} onClick={hide} />
            </div>
        </Card>
    );
}

export default YearRecapCard;
