import { useEffect, useState } from "react";
import { ChevronRight } from "../../components/icons/index.tsx";
import { getActivityInbox } from "../activity-inbox/api.ts";
import StravaCard from "./StravaCard.tsx";
import GoogleHealthCard from "./GoogleHealthCard.tsx";
import IntervalsIcuCard from "./IntervalsIcuCard.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import {t} from "../../i18n/index.ts";

/** Apps Bloom pulls data from: a row each, its settings in a popup, and the way to the workouts waiting for a decision. */
function AppsSection() {
    // How many imported workouts still wait for a decision (null: unknown).
    const [waiting, setWaiting] = useState<number | null>(null);
    const countWaiting = () => { getActivityInbox().then(items => setWaiting(items.length)).catch(() => null); };
    useEffect(countWaiting, []);
    return (
        <Card as="section" className="profile-section" id="apps">
            <CardHeader title={t("Connected apps")}
                action={!!waiting && <Button size="sm" variant="soft" to="/logbook/inbox" iconEnd={<ChevronRight aria-hidden />}>{t("{count} waiting", { count: waiting })}</Button>} />
            <div className="settings-rows">
                <StravaCard />
                <GoogleHealthCard />
                <IntervalsIcuCard onSynced={countWaiting} />
            </div>
        </Card>
    );
}

export default AppsSection;
