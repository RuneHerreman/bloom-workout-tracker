import { useEffect, useMemo, useState, type FormEvent } from "react";
import { HeartPulse, RotateCcw, Sparkles } from "lucide-react";
import { getZones, saveZones, type AutomaticZones, type ZonesState } from "./api.ts";
import {
    METHODS, ZONE_COUNT, ZONE_NAMES, boundsProblem, calculateBounds, formatRange, zoneColourVar, zoneRanges,
    type HeartRateZones, type ZoneMethod,
} from "./zones.ts";
import "../../assets/css/zones-shared.css";
import "./zones.css";

const errorText = (e: unknown, fallback: string) => (e as { error?: string } | null)?.error ?? fallback;

/** An input's text as a whole number, or null while it is empty or not a number. */
const toInt = (text: string): number | null => (/^\d{1,3}$/.test(text.trim()) ? Number(text) : null);

interface Draft {
    method: ZoneMethod;
    maxHr: string;
    restingHr: string;
    lthr: string;
    /** Upper bpm of zones 1 to 4 as typed. */
    bounds: string[];
    /** The bounds were typed over, so they are sent as they are instead of calculated again. */
    edited: boolean;
}

const text = (v: number | null) => (v == null ? "" : String(v));
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
/** Four texts for the bound inputs; empty ones while the figures aren't complete. */
const boundTexts = (bounds: number[] | null) => (bounds ?? ["", "", "", ""]).map(String).map(b => (b === "NaN" ? "" : b));

function draftFrom(zones: HeartRateZones | null, automatic: AutomaticZones): Draft {
    // Automatic (or nothing worked out yet): the figures stay in the draft, so picking a manual method starts from them.
    if (!zones || zones.method === "Automatic") {
        return {
            method: "Automatic",
            maxHr: text(automatic.maxHr), restingHr: text(automatic.restingHr), lthr: "",
            bounds: automatic.upperBounds.map(String), edited: false,
        };
    }
    const calculated = calculateBounds(zones.method, zones);
    return {
        method: zones.method,
        maxHr: text(zones.maxHr ?? automatic.maxHr), restingHr: text(zones.restingHr ?? automatic.restingHr), lthr: text(zones.lthr),
        bounds: zones.upperBounds.map(String),
        edited: !calculated || calculated.some((b, i) => b !== zones.upperBounds[i]),
    };
}

/**
 * Heart-rate zones (profile → Heart-rate zones). Automatic by default: Bloom works out the figures and says where they
 * came from. A manual method starts from those figures; you can adjust the bounds and save. Time in zone on every
 * activity is recounted on the server afterwards.
 */
function ZonesSection() {
    const [state, setState] = useState<ZonesState | null>(null);
    const [saved, setSaved] = useState<HeartRateZones | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let alive = true;
        getZones().then(
            s => { if (alive) { setState(s); setSaved(s.zones); setDraft(draftFrom(s.zones, s.automatic)); } },
            e => { if (alive) setError(errorText(e, "Couldn't load your heart-rate zones.")); },
        );
        return () => { alive = false; };
    }, []);

    const figures = useMemo(() => ({
        maxHr: draft ? toInt(draft.maxHr) : null,
        restingHr: draft ? toInt(draft.restingHr) : null,
        lthr: draft ? toInt(draft.lthr) : null,
    }), [draft]);

    if (!state || !draft) {
        return (
            <section className="profile-section" id="zones">
                <div className="profile-section-head"><h2 className="profile-section-title">Heart-rate zones</h2></div>
                {error ? <div className="error-banner">{error}</div> : <p className="gear-empty" aria-busy="true">Loading…</p>}
            </section>
        );
    }

    const automatic = draft.method === "Automatic";
    const calculated = automatic ? state.automatic.upperBounds : calculateBounds(draft.method, figures);
    const bounds = draft.bounds.map(toInt);
    const typed = bounds.every((b): b is number => b != null) ? bounds : null;
    const problem = !typed ? "Fill in every zone bound." : boundsProblem(typed);
    const needs = draft.method === "MaxHr" ? "max heart rate" : draft.method === "Lthr" ? "threshold heart rate" : "max and resting heart rate";
    const ranges = typed ? zoneRanges(typed) : null;
    // No zones saved yet means automatic: the background job saves them shortly.
    const dirty = automatic ? (saved != null && saved.method !== "Automatic") : !saved || draft.method !== saved.method || (draft.edited
        || figures.maxHr !== saved.maxHr || figures.restingHr !== saved.restingHr || figures.lthr !== saved.lthr
        || (typed != null && typed.some((b, i) => b !== saved.upperBounds[i])));

    /** Changing the method or a figure calculates the bounds again (typed-over bounds are replaced). */
    function change(patch: Partial<Pick<Draft, "method" | "maxHr" | "restingHr" | "lthr">>) {
        setNotice(null);
        setDraft(d => {
            if (!d) return d;
            const next = { ...d, ...patch };
            const b = next.method === "Automatic" ? state!.automatic.upperBounds : calculateBounds(next.method, {
                maxHr: toInt(next.maxHr), restingHr: toInt(next.restingHr), lthr: toInt(next.lthr),
            });
            return { ...next, bounds: boundTexts(b), edited: false };
        });
    }

    function editBound(i: number, value: string) {
        setNotice(null);
        setDraft(d => d && { ...d, bounds: d.bounds.map((b, k) => (k === i ? value : b)), edited: true });
    }

    function resetBounds() {
        if (calculated) setDraft(d => d && { ...d, bounds: calculated.map(String), edited: false });
    }

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (!typed || problem) return;
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const result = await saveZones(draft!.method === "Automatic"
                ? { method: "Automatic", maxHr: null, restingHr: null, lthr: null, upperBounds: null }
                : {
                    method: draft!.method,
                    maxHr: draft!.method === "Lthr" ? null : figures.maxHr,
                    restingHr: draft!.method === "HeartRateReserve" ? figures.restingHr : null,
                    lthr: draft!.method === "Lthr" ? figures.lthr : null,
                    upperBounds: draft!.edited ? typed : null,
                });
            setSaved(result);
            setDraft(draftFrom(result, state!.automatic));
            setNotice(result.method === "Automatic"
                ? "Automatic zones are on. Time in zone is being recounted for all your activities."
                : "Saved. Time in zone is being recounted for all your activities.");
        } catch (err) {
            setError(errorText(err, "Couldn't save your zones."));
        } finally {
            setBusy(false);
        }
    }

    const auto = state.automatic;

    return (
        <section className="profile-section" id="zones">
            <div className="profile-section-head">
                <h2 className="profile-section-title">Heart-rate zones</h2>
                <p className="profile-section-desc">
                    Five zones that every activity with a heart rate is measured against: how long you spent easy and how long hard.
                </p>
            </div>

            {error && <div className="error-banner">{error}</div>}
            {notice && <div className="profile-success-banner" role="status">{notice}</div>}

            <form className="zones-form" onSubmit={submit} aria-label="Heart-rate zones">
                <div className="profile-field">
                    <span className="profile-field-label" id="zoneMethodLabel">How are they calculated?</span>
                    <div className="profile-segmented zones-methods" role="radiogroup" aria-labelledby="zoneMethodLabel">
                        {METHODS.map(m => (
                            <button key={m.value} type="button" role="radio" aria-checked={draft.method === m.value}
                                className={draft.method === m.value ? "active" : undefined} onClick={() => change({ method: m.value })}>
                                {m.label}
                            </button>
                        ))}
                    </div>
                    <p className="zones-hint">{METHODS.find(m => m.value === draft.method)!.hint}</p>
                </div>

                {automatic ? (
                    <dl className="zones-auto">
                        <div>
                            <dt>Max heart rate</dt>
                            <dd><b>{auto.maxHr} bpm</b>
                                <span>{auto.maxHrSource === "Activities" && auto.maxHrOn
                                    ? `Reached in your activities, first on ${shortDate(auto.maxHrOn)}`
                                    : "Estimated from your age, until an activity goes higher"}</span>
                            </dd>
                        </div>
                        <div>
                            <dt>Resting heart rate</dt>
                            <dd>{auto.restingHr != null
                                ? <><b>{auto.restingHr} bpm</b><span>Your typical over the last 60 days</span></>
                                : <><b>Not known</b><span>Log resting heart rate or sync a watch; until then zones are % of max</span></>}
                            </dd>
                        </div>
                    </dl>
                ) : (
                <div className="zones-figures">
                    {draft.method !== "Lthr" && (
                        <div className="profile-field">
                            <label htmlFor="zoneMaxHr">Max heart rate (bpm)</label>
                            <input id="zoneMaxHr" type="text" inputMode="numeric" value={draft.maxHr} autoComplete="off"
                                onChange={e => change({ maxHr: e.target.value })} />
                            {auto.maxHr !== figures.maxHr && (
                                <button type="button" className="zones-suggest" onClick={() => change({ maxHr: String(auto.maxHr) })}>
                                    Use {auto.maxHr}, the automatic figure
                                </button>
                            )}
                        </div>
                    )}
                    {draft.method === "HeartRateReserve" && (
                        <div className="profile-field">
                            <label htmlFor="zoneRestingHr">Resting heart rate (bpm)</label>
                            <input id="zoneRestingHr" type="text" inputMode="numeric" value={draft.restingHr} autoComplete="off"
                                onChange={e => change({ restingHr: e.target.value })} />
                            {auto.restingHr != null && auto.restingHr !== figures.restingHr && (
                                <button type="button" className="zones-suggest" onClick={() => change({ restingHr: String(auto.restingHr) })}>
                                    Use {auto.restingHr}, your typical over 60 days
                                </button>
                            )}
                        </div>
                    )}
                    {draft.method === "Lthr" && (
                        <div className="profile-field">
                            <label htmlFor="zoneLthr">Threshold heart rate (bpm)</label>
                            <input id="zoneLthr" type="text" inputMode="numeric" value={draft.lthr} autoComplete="off"
                                onChange={e => change({ lthr: e.target.value })} />
                        </div>
                    )}
                </div>
                )}

                {!calculated && !draft.edited && <p className="zones-hint">Fill in your {needs} to calculate the zones.</p>}

                <div className="zones-table-scroll" tabIndex={0} role="region" aria-label="Zone bounds">
                    <table className="zones-table">
                        <thead>
                            <tr>
                                <th scope="col">Zone</th>
                                <th scope="col">Range (bpm)</th>
                                {!automatic && <th scope="col">Up to (bpm)</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {Array.from({ length: ZONE_COUNT }, (_, z) => (
                                <tr key={z}>
                                    <th scope="row">
                                        <span className="zone-swatch" style={{ background: zoneColourVar(z) }} aria-hidden="true" />
                                        Zone {z + 1} <span className="zones-zone-name">{ZONE_NAMES[z]}</span>
                                    </th>
                                    <td data-testid={`zone-range-${z + 1}`}>{ranges ? formatRange(ranges[z]) : "–"}</td>
                                    {!automatic && <td>
                                        {z < ZONE_COUNT - 1
                                            ? <input type="text" inputMode="numeric" aria-label={`Zone ${z + 1} upper bound in bpm`} className="zones-bound"
                                                value={draft.bounds[z] ?? ""} autoComplete="off" onChange={e => editBound(z, e.target.value)} />
                                            : <span className="zones-open">and up</span>}
                                    </td>}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {draft.edited && typed && problem && <p className="zones-problem" role="alert">{problem}</p>}

                <div className="profile-section-actions zones-actions">
                    {automatic && !dirty
                        ? <p className="zones-hint zones-auto-note">Kept up to date as new activities and resting readings come in.</p>
                        : (
                            <>
                                {!automatic && draft.edited && calculated && (
                                    <button type="button" className="button-component grey" onClick={resetBounds} disabled={busy}>
                                        <RotateCcw size={14} aria-hidden /> Recalculate
                                    </button>
                                )}
                                <button type="submit" className="button-component white" disabled={busy || !!problem || (!calculated && !draft.edited) || !dirty}>
                                    {automatic ? <Sparkles size={14} aria-hidden /> : <HeartPulse size={14} aria-hidden />}
                                    {busy ? " Saving…" : automatic ? " Use automatic zones" : " Save zones"}
                                </button>
                            </>
                        )}
                </div>
            </form>
        </section>
    );
}

export default ZonesSection;
