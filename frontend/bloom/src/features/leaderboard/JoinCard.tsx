import { useEffect, useState, type FormEvent } from "react";
import Button from "../../components/ui/Button.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import { usePreferences } from "../../context/PreferencesContext.tsx";
import { getMe, patchMe, peekMe, type User } from "../auth/api.ts";
import { clearLeaderboardCache } from "./api.ts";
import { t } from "../../i18n/index.ts";

/** Nobody is on the leaderboard until they say so; it's also where a username is first needed. */
function JoinCard({ onJoined }: { onJoined: () => void }) {
    const { update } = usePreferences();
    const [me, setMe] = useState<User | null>(() => peekMe() ?? null);
    const [username, setUsername] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => { getMe().then(setMe).catch(() => null); }, []);
    if (!me) return null;

    async function join(e: FormEvent) {
        e.preventDefault();
        const name = username.trim();
        if (!me!.username && !name) { setError(t("Pick a username")); return; }
        setBusy(true);
        setError(null);
        try {
            if (!me!.username) await patchMe({ username: name });
            await update({ privacy: { showOnLeaderboard: true } });
            clearLeaderboardCache();
            onJoined();
        } catch (err) {
            setError((err as { error?: string })?.error ?? t("Couldn't save, try again."));
            setBusy(false);
        }
    }

    return (
        <Card as="form" className="lb-join" onSubmit={join} noValidate aria-label={t("Join the leaderboard")}>
            <CardHeader title={t("Join the leaderboard")} subtitle={t("Others see your username and monthly totals. Until then only you see your place.")} />
            {!me.username
                ? <Field label={t("Username")} error={error}><Input maxLength={50} autoComplete="nickname" value={username} onChange={e => { setUsername(e.target.value); setError(null); }} /></Field>
                : error && <p className="ui-field-hint error" role="alert">{error}</p>}
            <Button type="submit" variant="primary" busy={busy}>{t("Join")}</Button>
        </Card>
    );
}

export default JoinCard;
