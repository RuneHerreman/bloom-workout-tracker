import Button from "../../components/ui/Button.tsx";
import { useEffect, useMemo, useState } from "react";
import { FileSpreadsheet, FileText, Braces, Download, Check } from "../../components/icons/index.tsx";
import Overlay from "../../components/general/OverlayComponent.tsx";
import Skeleton from "../../components/general/Skeleton.tsx";
import { getLogsWithTracks } from "../logbook/api.ts";
import { getBody } from "../body/api.ts";
import { getTemplates } from "../templates/api.ts";
import { searchExercises } from "../exercises/api.ts";
import { exportFoodLog } from "../food/api.ts";
import { useFeature } from "../../context/PreferencesContext.tsx";
import type { ExportFoodLogOutput } from "../food/types.ts";
import type { BodyEntry } from "../body/api.ts";
import type { Exercise } from "../exercises/api.ts";
import type { LoggedWorkout } from "../logbook/api.ts";
import type { WorkoutTemplate } from "../templates/api.ts";
import {
    type ExportFormat, type ExportRange, RANGE_LABELS,
    filterByRange, filterBodyByRange, exportDays, buildCsv, buildWorkbook, buildJson, downloadBlob, exportFilename,
} from "./exportData.ts";
import "./export.css";
import {t} from "../../i18n/index.ts";

const FORMATS: { value: ExportFormat; label: string; ext: string; desc: string; icon: typeof FileText }[] = [
    { value: "xlsx", label: t("Excel"),  ext: ".xlsx", desc: t("Sets & workout summary sheets"), icon: FileSpreadsheet },
    { value: "csv",  label: "CSV",    ext: ".csv",  desc: t("One row per set, works anywhere"), icon: FileText },
    { value: "json", label: "JSON",   ext: ".json", desc: t("Full backup incl. templates"),     icon: Braces },
];

interface Data {
    logs: LoggedWorkout[];
    templates: WorkoutTemplate[];
    exercises: Record<string, Exercise>;
    body: BodyEntry[];
}

function ExportOverlay({ onClose }: { onClose: () => void }) {
    const [format, setFormat] = useState<ExportFormat>("xlsx");
    const [range, setRange] = useState<ExportRange>("all");
    const [includeGps, setIncludeGps] = useState(false);
    const [data, setData] = useState<Data | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState(false);
    const nutrition = useFeature("nutrition");
    const [food, setFood] = useState<{ range: ExportRange; data: ExportFoodLogOutput } | null>(null);

    useEffect(() => {
        Promise.all([getLogsWithTracks(), getTemplates(), searchExercises(), getBody().catch(() => [])])
            .then(([logs, templates, exs, body]) => setData({
                logs, templates, exercises: Object.fromEntries(exs.map(e => [e.id, e])), body,
            }))
            .catch(() => setError(t("Couldn't load your data. Check your connection and try again.")));
    }, []);

    useEffect(() => {
        if (!nutrition) return;
        let current = true;
        const { from, to } = exportDays(range);
        exportFoodLog(from, to)
            .then(data => { if (current) setFood({ range, data }); })
            .catch(() => { if (current) setError(t("Couldn't load your data. Check your connection and try again.")); });
        return () => { current = false; };
    }, [nutrition, range]);

    // Undefined with Nutrition off; null while this range's food is still loading.
    const selectedFood = !nutrition ? undefined : food?.range === range ? food.data : null;
    const entryCount = selectedFood?.days.reduce((n, d) => n + d.entries.length, 0) ?? 0;
    const foodIncluded = format !== "csv" && entryCount > 0;
    const ready = data !== null && selectedFood !== null;

    const selected = useMemo(() => (data ? filterByRange(data.logs, range) : []), [data, range]);
    const selectedBody = useMemo(() => (data ? filterBodyByRange(data.body, range) : []), [data, range]);
    // The CSV is one table of sets; the body log goes in the Excel and JSON files.
    const bodyIncluded = format !== "csv" && selectedBody.length > 0;
    const setCount = selected.reduce((n, l) => n + l.exercises.reduce((m, e) => m + e.sets.length, 0), 0);
    const hasGps = selected.some(l => l.exercises.some(e => e.gpxData));

    function handleExport() {
        if (!data || !ready) return;
        const blob = format === "csv"
            ? buildCsv(selected, data.exercises)
            : format === "xlsx"
                ? buildWorkbook(selected, data.exercises, selectedBody, selectedFood ?? undefined)
                : buildJson(selected, data.templates, data.exercises, { includeGps, range, body: selectedBody, food: selectedFood ?? undefined });
        downloadBlob(blob, exportFilename(format));
        setDone(true);
        setTimeout(() => setDone(false), 2200);
    }

    return (
        <Overlay title={t("Export your data")} onClose={onClose}>
            <div className="export-panel">
                {error && <div className="error-banner">{error}</div>}

                <fieldset className="export-group">
                    <legend className="export-legend">{t("Format")}</legend>
                    <div className="export-formats" role="radiogroup">
                        {FORMATS.map(f => {
                            const Icon = f.icon;
                            const active = format === f.value;
                            return (
                                <button
                                    key={f.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    className={`export-format${active ? " active" : ""}`}
                                    onClick={() => setFormat(f.value)}
                                >
                                    <Icon size={18} className="export-format-icon" />
                                    <span className="export-format-label">{f.label} <small>{f.ext}</small></span>
                                    <span className="ui-field-hint">{f.desc}</span>
                                    {active && <Check size={12} className="export-format-check" />}
                                </button>
                            );
                        })}
                    </div>
                </fieldset>

                <fieldset className="export-group">
                    <legend className="export-legend">{t("Period")}</legend>
                    <div className="filter-chips">
                        {(Object.keys(RANGE_LABELS) as ExportRange[]).map(r => (
                            <button
                                key={r}
                                type="button"
                                className={`filter-chip${range === r ? " active" : ""}`}
                                aria-pressed={range === r}
                                onClick={() => setRange(r)}
                            >
                                <span className="ui-label">{RANGE_LABELS[r]}</span>
                            </button>
                        ))}
                    </div>
                </fieldset>

                {format === "json" && (
                    <label className={`export-check${hasGps ? "" : " disabled"}`}>
                        <input
                            type="checkbox"
                            checked={includeGps && hasGps}
                            disabled={!hasGps}
                            onChange={e => setIncludeGps(e.target.checked)}
                        />
                        {t("Include GPS tracks")}{" "}<small>{t("(makes the file much larger)")}</small>
                    </label>
                )}

                <div className="ui-panel export-summary">
                    {data && ready ? (
                        selected.length || bodyIncluded || foodIncluded ? (
                            <p>
                                <b>{selected.length}</b>{" "}{selected.length === 1 ? t("workout") : t("workouts")} · <b>{setCount}</b>{" "}{setCount === 1 ? t("set") : t("sets")}
                                {format === "json" && <> · <b>{data.templates.length}</b>{" "}{data.templates.length === 1 ? t("template") : t("templates")}</>}
                                {bodyIncluded && <> · <b>{selectedBody.length}</b>{" "}{selectedBody.length === 1 ? t("body log day") : t("body log days")}</>}
                                {foodIncluded && <> · <b>{entryCount}</b>{" "}{entryCount === 1 ? t("food entry") : t("food entries")}</>}
                                {format === "csv" && (selectedBody.length > 0 || entryCount > 0) && (
                                    <span className="export-note">
                                        {selectedBody.length > 0 && entryCount > 0 ? t("The body log and food log are in the Excel and JSON exports.")
                                            : selectedBody.length > 0 ? t("The body log is in the Excel and JSON exports.")
                                            : t("The food log is in the Excel and JSON exports.")}
                                    </span>
                                )}
                            </p>
                        ) : (
                            <p>{t("No workouts in this period.")}</p>
                        )
                    ) : !error ? (
                        <Skeleton width="12rem" height="0.9rem" />
                    ) : null}
                </div>

                <Button variant="primary"
                    className="export-submit"
                    disabled={!ready || (selected.length === 0 && !bodyIncluded && !foodIncluded && format !== "json")}
                    icon={done ? <Check aria-hidden /> : <Download aria-hidden />}
                    onClick={handleExport}
                >{done ? t("Downloaded") : t("Download {value}", { value: exportFilename(format) })}</Button>
            </div>
        </Overlay>
    );
}

export default ExportOverlay;
