import LoadFailed from "../../components/ui/LoadFailed.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { HeartPulse, RotateCcw } from "../../components/icons/index.tsx";
import { getZones, saveZones, type AutomaticZones, type ZonesState } from "./api.ts";
import {
    METHODS, ZONE_COUNT, ZONE_NAMES, boundsProblem, calculateBounds, formatRange, zoneColourVar, zoneRanges,
    type HeartRateZones, type ZoneMethod,
} from "./zones.ts";
import "../../assets/css/zones-shared.css";
import "./zones.css";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import Button from "../../components/ui/Button.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { locale } from "../../i18n/index.ts";
import {t} from "../../i18n/index.ts";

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
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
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

    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let alive = true;
        getZones().then(
            s => { if (alive) { setState(s); setSaved(s.zones); setDraft(draftFrom(s.zones, s.automatic)); } },
            e => { if (alive) setError(errorText(e, t("Couldn't load your heart-rate zones."))); },
        );
        return () => { alive = false; };
    }, [attempt]);

    const figures = useMemo(() => ({
        maxHr: draft ? toInt(draft.maxHr) : null,
        restingHr: draft ? toInt(draft.restingHr) : null,
        lthr: draft ? toInt(draft.lthr) : null,
    }), [draft]);

    if (!state || !draft) {
        return (
            <Card as="section" className="profile-section" id="zones">
                <CardHeader title={t("Heart-rate zones")} />
                {error ? <LoadFailed onRetry={() => { setError(null); setAttempt(n => n + 1); }}>{t("Couldn't load your heart-rate zones.")}</LoadFailed> : <Skeleton height="10rem" radius="var(--radius-md)" />}
            </Card>
        );
    }

    const automatic = draft.method === "Automatic";
    const calculated = automatic ? state.automatic.upperBounds : calculateBounds(draft.method, figures);
    const bounds = draft.bounds.map(toInt);
    const typed = bounds.every((b): b is number => b != null) ? bounds : null;
    const problem = !typed ? t("Fill in every zone bound.") : boundsProblem(typed);
    const needs = draft.method === "MaxHr" ? t("max heart rate") : draft.method === "Lthr" ? t("threshold heart rate") : t("max and resting heart rate");
    const ranges = typed ? zoneRanges(typed) : null;
    const dirty = automatic ? saved?.method !== "Automatic" : !saved || draft.method !== saved.method || (draft.edited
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
            setNotice(t("Saved. Activities are being recounted."));
        } catch (err) {
            setError(errorText(err, t("Couldn't save your zones.")));
        } finally {
            setBusy(false);
        }
    }

    const auto = state.automatic;

    return (
        <Card as="section" className="profile-section" id="zones">
            <CardHeader title={t("Heart-rate zones")} />

            {error && <div className="error-banner">{error}</div>}

            <form className="profile-form" onSubmit={submit} aria-label={t("Heart-rate zones")}>
                <Field label={t("Calculated from")} info={METHODS.find(m => m.value === draft.method)?.hint}>
                    <Segmented label={t("Calculated from")} fill value={draft.method} onChange={v => change({ method: v })}
                        options={METHODS.map(m => ({ value: m.value, label: m.label }))} />
                </Field>

                {automatic ? (
                    <StatGrid stats={[
                        { label: t("Max heart rate"), value: auto.maxHr, unit: "bpm",
                            note: auto.maxHrSource === "Activities" && auto.maxHrOn ? t("Reached {value}", { value: shortDate(auto.maxHrOn) }) : auto.maxHrSource === "Age" ? t("From your age") : t("Add your date of birth") },
                        auto.restingHr != null
                            ? { label: t("Resting heart rate"), value: auto.restingHr, unit: "bpm", note: t("Typical, 60 days") }
                            : { label: t("Resting heart rate"), value: "—", note: t("Not logged yet") },
                    ]} />
                ) : (
                    <FieldGrid>
                        {draft.method !== "Lthr" && (
                            <Field label={t("Max heart rate")} hint={auto.maxHr !== figures.maxHr
                                ? <button type="button" className="ui-btn link" onClick={() => change({ maxHr: String(auto.maxHr) })}><span className="ui-btn-label">{t("Use {maxHr}", { maxHr: auto.maxHr })}</span></button>
                                : undefined}>
                                <Input inputMode="numeric" value={draft.maxHr} autoComplete="off" suffix="bpm" onChange={e => change({ maxHr: e.target.value })} />
                            </Field>
                        )}
                        {draft.method === "HeartRateReserve" && (
                            <Field label={t("Resting heart rate")} hint={auto.restingHr != null && auto.restingHr !== figures.restingHr
                                ? <button type="button" className="ui-btn link" onClick={() => change({ restingHr: String(auto.restingHr) })}><span className="ui-btn-label">{t("Use {restingHr}", { restingHr: auto.restingHr })}</span></button>
                                : undefined}>
                                <Input inputMode="numeric" value={draft.restingHr} autoComplete="off" suffix="bpm" onChange={e => change({ restingHr: e.target.value })} />
                            </Field>
                        )}
                        {draft.method === "Lthr" && (
                            <Field label={t("Threshold heart rate")} info={t("About what you can hold for 30 to 60 minutes.")}>
                                <Input inputMode="numeric" value={draft.lthr} autoComplete="off" suffix="bpm" onChange={e => change({ lthr: e.target.value })} />
                            </Field>
                        )}
                    </FieldGrid>
                )}

                {!calculated && !draft.edited && <EmptyState>{t("Fill in your {needs} to see the zones", { needs })}</EmptyState>}

                {typed && (
                    <div className="zones-strip" aria-hidden>
                        <div className="zones-strip-bar">{Array.from({ length: ZONE_COUNT }, (_, z) => <span key={z} style={{ background: zoneColourVar(z) }} />)}</div>
                        <div className="zones-strip-marks">{typed.map((b, i) => <span key={i} style={{ left: `${(i + 1) * 20}%` }}>{b}</span>)}</div>
                    </div>
                )}

                <ol className="zones-list" aria-label={t("Zones")}>
                    {Array.from({ length: ZONE_COUNT }, (_, z) => (
                        <li key={z}>
                            <span className="zones-dot" style={{ background: zoneColourVar(z) }} aria-hidden />
                            <span className="zones-name"><b>Z{z + 1}</b> {ZONE_NAMES[z]}</span>
                            {automatic || z === ZONE_COUNT - 1
                                ? <span className="zones-range" data-testid={`zone-range-${z + 1}`}>{ranges ? formatRange(ranges[z]) : "–"}<small>bpm</small></span>
                                : <span className="zones-range" data-testid={`zone-range-${z + 1}`}>
                                    <span className="zones-from">{ranges?.[z].from != null ? `${ranges[z].from} –` : t("up to")}</span>
                                    <Input size="sm" inputMode="numeric" aria-label={t("Zone {value} upper bound in bpm", { value: z + 1 })} className="zones-bound"
                                        value={draft.bounds[z] ?? ""} autoComplete="off" onChange={e => editBound(z, e.target.value)} />
                                </span>}
                        </li>
                    ))}
                </ol>

                {draft.edited && typed && problem && <p className="ui-field-hint error" role="alert">{problem}</p>}

                <div className="profile-form-actions">
                    {notice && <span className="profile-ok zones-notice" role="status">{notice}</span>}
                    {!automatic && draft.edited && calculated && (
                        <Button variant="ghost" icon={<RotateCcw aria-hidden />} onClick={resetBounds} disabled={busy}>{t("Recalculate")}</Button>
                    )}
                    <Button type="submit" icon={<HeartPulse aria-hidden />} busy={busy} disabled={!!problem || (!calculated && !draft.edited) || !dirty}>{t("Save zones")}</Button>
                </div>
            </form>
        </Card>
    );
}

export default ZonesSection;
