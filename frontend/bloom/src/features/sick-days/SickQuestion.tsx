import { useRef, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import { localToday } from "../body/api.ts";
import { answerSickQuestion } from "./api.ts";
import SickSheet from "./SickSheet.tsx";
import "./sick-days.css";
import { t } from "../../i18n/index.ts";

/** Under the note on unusual nights, once per run of them (#395). It asks, and never says what the nights mean. */
function SickQuestion({ since }: { since: string }) {
    const button = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    return (
        <div className="sick-question" role="group" aria-label={t("Sick days")}>
            <p>{t("Mark these as sick days?")}</p>
            <div className="sick-actions">
                <Button ref={button} size="sm" variant="soft" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>{t("Mark them")}</Button>
                <Button size="sm" variant="ghost" onClick={() => void answerSickQuestion(localToday()).catch(() => null)}>{t("No")}</Button>
            </div>
            {open && <SickSheet anchor={button} start={since} going onClose={() => setOpen(false)} />}
        </div>
    );
}

export default SickQuestion;
