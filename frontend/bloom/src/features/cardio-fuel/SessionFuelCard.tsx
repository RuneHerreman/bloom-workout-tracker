import { useEffect, useState } from "react";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import MoreLink from "../../components/ui/MoreLink.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { cardioFuelOn } from "../../components/navigation.ts";
import { getTemplates, peekTemplates } from "../templates/api.ts";
import { getLogs, peekLogs } from "../logbook/api.ts";
import { getCardioFuel } from "./api.ts";
import { formatMinutes, parseMinutes } from "./duration.ts";
import { hasCardio, sessionMinutes } from "./sessionMinutes.ts";
import { readGel } from "./gel.ts";
import FuelSchedule from "./FuelSchedule.tsx";
import { t } from "../../i18n/index.ts";
import "./cardio-fuel.css";

function Content({ templateId }: { templateId: string }) {
    const [templates, setTemplates] = useState(() => peekTemplates() ?? []);
    const [logs, setLogs] = useState(() => peekLogs() ?? []);
    const [limit, setLimit] = useState(60);
    const [typed, setTyped] = useState<string | null>(null);
    const exercises = templates.find(x => x.id === templateId)?.exercises ?? [];
    const cardio = hasCardio(exercises);

    useEffect(() => {
        getTemplates().then(setTemplates, () => {});
        getLogs().then(setLogs, () => {});
    }, [templateId]);
    useEffect(() => {
        if (cardio) getCardioFuel().then(f => setLimit(f.limitGramsPerHour), () => { /* the default limit */ });
    }, [cardio]);

    if (!cardio) return null;
    const planned = sessionMinutes(exercises, logs);
    const time = typed ?? (planned ? formatMinutes(planned) : "");
    const minutes = parseMinutes(time);
    return (
        <Card as="section" className="fuel-card" aria-label={t("Cardio fuel")}>
            <CardHeader title={t("Cardio fuel")} as="h3" action={<MoreLink to="/tools/cardio-fuel">{t("More")}</MoreLink>} />
            <Field label={t("Expected time")}><Input value={time} placeholder="1:30" onChange={e => setTyped(e.target.value)} /></Field>
            {minutes ? <FuelSchedule session={{ sport: "Running", minutes }} limit={limit} gelG={readGel()} />
                : <p className="fuel-muted">{t("Type a time like 1:30.")}</p>}
        </Card>
    );
}

/** What to take during a planned session with cardio (#341). */
export default function SessionFuelCard({ templateId }: { templateId: string }) {
    const on = cardioFuelOn(usePreferences().preferences);
    return on ? <Content key={templateId} templateId={templateId} /> : null;
}
