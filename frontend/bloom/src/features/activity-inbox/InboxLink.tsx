import { useEffect, useState } from "react";
import Button from "../../components/ui/Button.tsx";
import { Inbox } from "../../components/icons/index.tsx";
import { getActivityInbox } from "./api.ts";
import { readLast, writeLast } from "../../utils/lastSeen.ts";
import {t} from "../../i18n/index.ts";

/** A header button to the inbox, shown only while workouts wait (or the count can't be had: then nothing). */
function InboxLink() {
    const [pending, setPending] = useState(() => readLast<number>("inbox") ?? 0);
    useEffect(() => {
        getActivityInbox().then(items => { setPending(items.length); writeLast("inbox", items.length); }).catch(() => null);
    }, []);
    if (pending === 0) return null;
    return (
        <Button to="/logbook/inbox" icon={<Inbox aria-hidden />}>{t("{pending} to log", { pending })}</Button>
    );
}

export default InboxLink;
