import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "../../components/icons/index.tsx";
import {
    createAccessToken, describeToken, EXPIRY_OPTIONS, listAccessTokens, revokeAccessToken, SCOPES,
    type AccessTokenData, type AccessTokenScope,
} from "./accessTokens.ts";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import Field from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import {t} from "../../i18n/index.ts";

const errorText = (e: unknown, fallback: string) =>
    (e as { error?: string } | null)?.error ?? fallback;

/**
 * Personal access tokens: for scripts, phone automations and AI tools that call the API without your password.
 * A new token's secret is shown once, right after it's made; the list only ever shows names and dates.
 */
function AccessTokensSection() {
    const [tokens, setTokens] = useState<AccessTokenData[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const [revealed, setRevealed] = useState<{ name: string; secret: string } | null>(null);
    const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);

    useEffect(() => {
        listAccessTokens()
            .then(setTokens)
            .catch(e => setError(errorText(e, t("Couldn't load your tokens."))))
            .finally(() => setLoaded(true));
    }, []);

    function created(token: AccessTokenData, secret: string) {
        setTokens(prev => [token, ...prev]);
        setRevealed({ name: token.name, secret });
        setCreating(false);
    }

    async function revoke(id: string) {
        setError(null);
        try {
            await revokeAccessToken(id);
            setTokens(prev => prev.filter(entry => entry.id !== id));
        } catch (e) {
            setError(errorText(e, t("Couldn't revoke that token.")));
        } finally {
            setConfirmRevoke(null);
        }
    }

    return (
        <Card as="section" className="profile-section" id="tokens">
            <CardHeader title={t("Access tokens")} action={!creating && !revealed && (
                <Button size="sm" icon={<Plus aria-hidden />} onClick={() => { setCreating(true); setError(null); }}>{t("New token")}</Button>
            )} />

            {error && <div className="error-banner">{error}</div>}
            {revealed && <SecretReveal {...revealed} onDone={() => setRevealed(null)} />}
            {creating && <NewTokenForm onCreated={created} onCancel={() => setCreating(false)} />}

            {!loaded ? null : tokens.length === 0 ? (
                !creating && <EmptyState icon={<KeyRound size={16} />}>{t("No tokens. Make one per app or script.")}</EmptyState>
            ) : (
                <div className="settings-rows" role="list" aria-label={t("Your access tokens")}>
                    {tokens.map(entry => (
                        <div role="listitem" key={entry.id} className={entry.expired ? "token-expired" : undefined}>
                            <SettingRow icon={<KeyRound size={16} />} label={entry.name} hint={describeToken(entry)}
                                control={confirmRevoke === entry.id ? <>
                                    <Button size="sm" variant="ghost" onClick={() => setConfirmRevoke(null)}>{t("Cancel")}</Button>
                                    <Button size="sm" variant="danger" onClick={() => revoke(entry.id)}>{t("Revoke")}</Button>
                                </> : <Button size="sm" variant="ghost" iconOnly label={t("Revoke {name}", { name: entry.name })} icon={<Trash2 aria-hidden />} onClick={() => setConfirmRevoke(entry.id)} />} />
                        </div>
                    ))}
                </div>
            )}
        </Card>
    );
}

function NewTokenForm({ onCreated, onCancel }: {
    onCreated: (token: AccessTokenData, secret: string) => void;
    onCancel: () => void;
}) {
    const [name, setName] = useState("");
    const [scopes, setScopes] = useState<AccessTokenScope[]>(["ingest:write"]);
    const [days, setDays] = useState<number | null>(90);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const toggle = (s: AccessTokenScope) =>
        setScopes(prev => (prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]));

    async function submit(e: FormEvent) {
        e.preventDefault();
        setSaving(true);
        setError(null);
        try {
            const res = await createAccessToken({ name: name.trim(), scopes, expiresInDays: days });
            onCreated(res.token, res.secret);
        } catch (err) {
            setError(errorText(err, t("Couldn't make the token.")));
            setSaving(false);
        }
    }

    return (
        <form className="profile-form ui-panel profile-subform" onSubmit={submit} aria-label={t("New access token")}>
            {error && <div className="error-banner">{error}</div>}
            <Field label={t("Name")}><Input value={name} maxLength={64} required autoFocus placeholder={t("e.g. Health Connect bridge")} onChange={e => setName(e.target.value)} /></Field>
            <fieldset className="profile-fieldset">
                <legend className="ui-field-label">{t("What it may do")}</legend>
                {SCOPES.map(s => <Checkbox key={s.value} label={<><b>{s.label}</b> <span className="ui-setting-hint">{s.hint}</span></>} checked={scopes.includes(s.value)} onChange={() => toggle(s.value)} />)}
            </fieldset>
            <Field label={t("Expires after")}>
                <Segmented label={t("Expires after")} fill value={String(days)} onChange={v => setDays(v === "null" ? null : Number(v))}
                    options={EXPIRY_OPTIONS.map(o => ({ value: String(o.days), label: o.label }))} />
            </Field>
            <div className="profile-form-actions">
                <Button variant="ghost" onClick={onCancel} disabled={saving}>{t("Cancel")}</Button>
                <Button type="submit" variant="primary" icon={<KeyRound aria-hidden />} busy={saving} disabled={!name.trim() || scopes.length === 0}>{t("Make token")}</Button>
            </div>
        </form>
    );
}

function SecretReveal({ name, secret, onDone }: { name: string; secret: string; onDone: () => void }) {
    const [copied, setCopied] = useState(false);

    async function copy() {
        try {
            await navigator.clipboard.writeText(secret);
            setCopied(true);
        } catch {
            setCopied(false);
        }
    }

    return (
        <div className="ui-panel profile-subform token-reveal" role="status">
            <p><b>{name}</b>{" "}{t("is ready. Copy it now: Bloom won't show it again.")}</p>
            <p className="token-secret"><code aria-label={t("Your new token")}>{secret}</code></p>
            <p className="ui-setting-hint">{t("Send it as")}{" "}<code>Authorization: Bearer …</code></p>
            <div className="profile-form-actions">
                <Button variant="ghost" onClick={onDone}>{t("Done")}</Button>
                <Button variant="primary" icon={copied ? <Check aria-hidden /> : <Copy aria-hidden />} onClick={copy}>{copied ? t("Copied") : t("Copy token")}</Button>
            </div>
        </div>
    );
}

export default AccessTokensSection;
