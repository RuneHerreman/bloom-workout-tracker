import { useEffect, useMemo, useState, type FormEvent } from "react";
import { HeartPulse, RotateCcw, Trash2 } from "lucide-react";
import { clearZones, getZones, saveZones, type ZonesState } from "./api.ts";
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
/** Four texts for the bound inputs; empty ones while the figures aren't complete. */
const boundTexts = (bounds: number[] | null) => (bounds ?? ["", "", "", ""]).map(String).map(b => (b === "NaN" ? "" : b));

function draftFrom(zones: HeartRateZones | null, state: ZonesState): Draft {
    if (zones) {
        const calculated = calculateBounds(zones.method, zones);
        return {
            method: zones.method,
            maxHr: text(zones.maxHr), restingHr: text(zones.restingHr), lthr: text(zones.lthr),
            bounds: zones.upperBounds.map(String),
            edited: !calculated || calculated.some((b, i) => b !== zones.upperBounds[i]),
        };
    }
    // Nothing saved yet: start from % of max HR with the highest heart rate seen in the activities.
    const maxHr = state.suggestion.maxHr;
    const bounds = calculateBounds("MaxHr", { maxHr, restingHr: null, lthr: null });
    return {
        method: "MaxHr",
        maxHr: text(maxHr), restingHr: text(state.suggestion.restingHr), lthr: "",
        bounds: boundTexts(bounds), edited: false,
    };
}

/**
 * Heart-rate zones (profile → Heart-rate zones): pick how they're calculated, fill in the figures it needs, adjust
 * the five bounds if you like and save. Time in zone on every activity is recounted on the server afterwards.
 */
function ZonesSection() {
    const [state, setState] = useState<ZonesState | null>(null);
    const [saved, setSaved] = useState<HeartRateZones | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [confirmRemove, setConfirmRemove] = useState(false);

    useEffect(() => {
        let alive = true;
        getZones().then(
            s => { if (alive) { setState(s); setSaved(s.zones); setDraft(draftFrom(s.zones, s)); } },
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

    const calculated = calculateBounds(draft.method, figures);
    const bounds = draft.bounds.map(toInt);
    const typed = bounds.every((b): b is number => b != null) ? bounds : null;
    const problem = !typed ? "Fill in every zone bound." : boundsProblem(typed);
    const needs = draft.method === "MaxHr" ? "max heart rate" : draft.method === "Lthr" ? "threshold heart rate" : "max and resting heart rate";
    const ranges = typed ? zoneRanges(typed) : null;
    const dirty = !saved || draft.method !== saved.method || draft.edited
        || figures.maxHr !== saved.maxHr || figures.restingHr !== saved.restingHr || figures.lthr !== saved.lthr
        || (typed != null && typed.some((b, i) => b !== saved.upperBounds[i]));

    /** Changing the method or a figure calculates the bounds again (typed-over bounds are replaced). */
    function change(patch: Partial<Pick<Draft, "method" | "maxHr" | "restingHr" | "lthr">>) {
        setNotice(null);
        setDraft(d => {
            if (!d) return d;
            const next = { ...d, ...patch };
            const b = calculateBounds(next.method, {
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
            const result = await saveZones({
                method: draft!.method,
                maxHr: draft!.method === "Lthr" ? null : figures.maxHr,
                restingHr: draft!.method === "HeartRateReserve" ? figures.restingHr : null,
                lthr: draft!.method === "Lthr" ? figures.lthr : null,
                upperBounds: draft!.edited ? typed : null,
            });
            setSaved(result);
            setDraft(draftFrom(result, state!));
            setNotice("Saved. Time in zone is being recounted for all your activities.");
        } catch (err) {
            setError(errorText(err, "Couldn't save your zones."));
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        setBusy(true);
        setError(null);
        try {
            await clearZones();
            setSaved(null);
            setDraft(draftFrom(null, state!));
            setNotice("Zones removed. Activities no longer show time in zone.");
        } catch (err) {
            setError(errorText(err, "Couldn't remove your zones."));
        } finally {
            setBusy(false);
            setConfirmRemove(false);
        }
    }

    const suggestion = state.suggestion;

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

                <div className="zones-figures">
                    {draft.method !== "Lthr" && (
                        <div className="profile-field">
                            <label htmlFor="zoneMaxHr">Max heart rate (bpm)</label>
                            <input id="zoneMaxHr" type="text" inputMode="numeric" value={draft.maxHr} autoComplete="off"
                                onChange={e => change({ maxHr: e.target.value })} />
                            {suggestion.maxHr != null && suggestion.maxHr !== figures.maxHr && (
                                <button type="button" className="zones-suggest" onClick={() => change({ maxHr: String(suggestion.maxHr) })}>
                                    Use {suggestion.maxHr}, your highest in activities
                                </button>
                            )}
                        </div>
                    )}
                    {draft.method === "HeartRateReserve" && (
                        <div className="profile-field">
                            <label htmlFor="zoneRestingHr">Resting heart rate (bpm)</label>
                            <input id="zoneRestingHr" type="text" inputMode="numeric" value={draft.restingHr} autoComplete="off"
                                onChange={e => change({ restingHr: e.target.value })} />
                            {suggestion.restingHr != null && suggestion.restingHr !== figures.restingHr && (
                                <button type="button" className="zones-suggest" onClick={() => change({ restingHr: String(suggestion.restingHr) })}>
                                    Use {suggestion.restingHr}, your typical over 60 days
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

                {!calculated && !draft.edited && <p className="zones-hint">Fill in your {needs} to calculate the zones.</p>}

                <div className="zones-table-scroll" tabIndex={0} role="region" aria-label="Zone bounds">
                    <table className="zones-table">
                        <thead>
                            <tr>
                                <th scope="col">Zone</th>
                                <th scope="col">Range (bpm)</th>
                                <th scope="col">Up to (bpm)</th>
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
                                    <td>
                                        {z < ZONE_COUNT - 1
                                            ? <input type="text" inputMode="numeric" aria-label={`Zone ${z + 1} upper bound in bpm`} className="zones-bound"
                                                value={draft.bounds[z] ?? ""} autoComplete="off" onChange={e => editBound(z, e.target.value)} />
                                            : <span className="zones-open">and up</span>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {draft.edited && typed && problem && <p className="zones-problem" role="alert">{problem}</p>}

                <div className="profile-section-actions zones-actions">
                    {confirmRemove ? (
                        <>
                            <button type="button" className="button-component grey" onClick={() => setConfirmRemove(false)} disabled={busy}>Keep zones</button>
                            <button type="button" className="button-component red" onClick={remove} disabled={busy}>Remove zones</button>
                        </>
                    ) : (
                        <>
                            {saved && (
                                <button type="button" className="button-component grey zones-remove" onClick={() => setConfirmRemove(true)} disabled={busy}>
                                    <Trash2 size={14} aria-hidden /> Remove
                                </button>
                            )}
                            {draft.edited && calculated && (
                                <button type="button" className="button-component grey" onClick={resetBounds} disabled={busy}>
                                    <RotateCcw size={14} aria-hidden /> Recalculate
                                </button>
                            )}
                            <button type="submit" className="button-component white" disabled={busy || !!problem || (!calculated && !draft.edited) || !dirty}>
                                <HeartPulse size={14} aria-hidden /> {busy ? "Saving…" : "Save zones"}
                            </button>
                        </>
                    )}
                </div>
            </form>
        </section>
    );
}

export default ZonesSection;
