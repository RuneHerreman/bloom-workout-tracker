import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import {
    createAccessToken, describeToken, EXPIRY_OPTIONS, listAccessTokens, revokeAccessToken, SCOPES,
    type AccessTokenData, type AccessTokenScope,
} from "./accessTokens.ts";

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
            .catch(e => setError(errorText(e, "Couldn't load your tokens.")))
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
            setTokens(prev => prev.filter(t => t.id !== id));
        } catch (e) {
            setError(errorText(e, "Couldn't revoke that token."));
        } finally {
            setConfirmRevoke(null);
        }
    }

    return (
        <section className="profile-section" id="access-tokens">
            <div className="profile-section-head profile-section-head-row">
                <div>
                    <h2 className="profile-section-title">Access tokens</h2>
                    <p className="profile-section-desc">
                        Let scripts, phone automations and AI tools use Bloom without your password. A token can only do what you tick.
                    </p>
                </div>
                {!creating && !revealed && (
                    <button type="button" className="button-component white" onClick={() => { setCreating(true); setError(null); }}>
                        <Plus size={14} aria-hidden /> New token
                    </button>
                )}
            </div>

            {error && <div className="error-banner">{error}</div>}

            {revealed && <SecretReveal {...revealed} onDone={() => setRevealed(null)} />}
            {creating && <NewTokenForm onCreated={created} onCancel={() => setCreating(false)} />}

            {!loaded ? null : tokens.length === 0 ? (
                !creating && <p className="gear-empty">No tokens yet. Make one for each app or script, so you can revoke them one at a time.</p>
            ) : (
                <ul className="custom-ex-list" aria-label="Your access tokens">
                    {tokens.map(t => (
                        <li key={t.id} className={`custom-ex-item token-item${t.expired ? " expired" : ""}`}>
                            <KeyRound size={16} className="token-item-icon" aria-hidden />
                            <div className="custom-ex-text">
                                <span className="custom-ex-name">{t.name}</span>
                                <span className="token-meta">{describeToken(t)}</span>
                            </div>
                            {confirmRevoke === t.id ? (
                                <div className="token-confirm">
                                    <button type="button" className="button-component grey" onClick={() => setConfirmRevoke(null)}>Cancel</button>
                                    <button type="button" className="button-component red" onClick={() => revoke(t.id)}>Revoke</button>
                                </div>
                            ) : (
                                <button type="button" className="gear-icon-btn danger" aria-label={`Revoke ${t.name}`} title="Revoke"
                                    onClick={() => setConfirmRevoke(t.id)}>
                                    <Trash2 size={14} aria-hidden />
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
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
            setError(errorText(err, "Couldn't make the token."));
            setSaving(false);
        }
    }

    return (
        <form className="token-form" onSubmit={submit} aria-label="New access token">
            {error && <div className="error-banner">{error}</div>}
            <div className="profile-field">
                <label htmlFor="tokenName">Name</label>
                <input id="tokenName" type="text" value={name} maxLength={64} required autoFocus
                    placeholder="e.g. Health Connect bridge" onChange={e => setName(e.target.value)} />
            </div>

            <fieldset className="token-scopes">
                <legend className="profile-field-label">What it may do</legend>
                {SCOPES.map(s => (
                    <label key={s.value} className="token-scope">
                        <input type="checkbox" checked={scopes.includes(s.value)} onChange={() => toggle(s.value)} />
                        <span><b>{s.label}</b> <span className="token-scope-hint">{s.hint}</span></span>
                    </label>
                ))}
            </fieldset>

            <div className="profile-field">
                <span className="profile-field-label" id="tokenExpiryLabel">Expires after</span>
                <div className="profile-segmented" role="radiogroup" aria-labelledby="tokenExpiryLabel">
                    {EXPIRY_OPTIONS.map(o => (
                        <button key={o.label} type="button" role="radio" aria-checked={days === o.days}
                            className={days === o.days ? "active" : undefined} onClick={() => setDays(o.days)}>
                            {o.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="profile-section-actions token-form-actions">
                <button type="button" className="button-component grey" onClick={onCancel} disabled={saving}>Cancel</button>
                <button type="submit" className="button-component white" disabled={saving || !name.trim() || scopes.length === 0}>
                    <KeyRound size={14} aria-hidden /> {saving ? "Making…" : "Make token"}
                </button>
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
        <div className="token-reveal" role="status">
            <p className="token-reveal-title"><b>{name}</b> is ready. Copy it now: Bloom won't show it again.</p>
            <p className="token-secret"><code aria-label="Your new token">{secret}</code></p>
            <p className="token-reveal-hint">Send it as <code>Authorization: Bearer …</code></p>
            <div className="profile-section-actions token-form-actions">
                <button type="button" className="button-component grey" onClick={onDone}>Done</button>
                <button type="button" className="button-component white" onClick={copy}>
                    {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied ? "Copied" : "Copy token"}
                </button>
            </div>
        </div>
    );
}

export default AccessTokensSection;
