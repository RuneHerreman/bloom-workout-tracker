import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Inbox } from "lucide-react";
import { getActivityInbox } from "./api.ts";

/** A header button to the inbox, shown only while workouts wait (or the count can't be had: then nothing). */
function InboxLink() {
    const [pending, setPending] = useState(0);
    useEffect(() => {
        getActivityInbox().then(items => setPending(items.length)).catch(() => null);
    }, []);
    if (pending === 0) return null;
    const label = `${pending} workout${pending === 1 ? "" : "s"} waiting`;
    return (
        <Link to="/logbook/inbox" className="header-icon-btn" aria-label={label} title={label}>
            <Inbox size={15} aria-hidden />
        </Link>
    );
}

export default InboxLink;
