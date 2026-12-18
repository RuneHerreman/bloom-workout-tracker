import { useDeferredValue, useMemo, useState } from "react";
import { Download } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Input from "../../components/ui/Input.tsx";
import Select from "../../components/ui/Select.tsx";
import type { Exercise } from "../exercises/api.ts";
import { downloadBlob } from "../export/exportData.ts";
import {t} from "../../i18n/index.ts";

const PAGE = 60;

/** Quotes a CSV cell when needed. */
const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function exercisesCsv(exercises: Exercise[]): Blob {
    const rows = [["Name", "Type", "Target muscles", "Custom"], ...exercises.map(e => [e.name, e.type, e.targetMuscles.join(", "), e.isCustom ? "yes" : ""])];
    // BOM so Excel opens it as UTF-8.
    return new Blob(["﻿" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
}

/** Every exercise in the account, so people converting their own notes can see which names Bloom knows. */
function ExerciseList({ exercises }: { exercises: Exercise[] }) {
    const [query, setQuery] = useState("");
    const [type, setType] = useState<"All" | Exercise["type"]>("All");
    const [limit, setLimit] = useState(PAGE);
    const deferred = useDeferredValue(query);

    const filtered = useMemo(() => {
        const q = deferred.trim().toLowerCase();
        return exercises
            .filter(e => (type === "All" || e.type === type) && (!q || e.name.toLowerCase().includes(q) || e.targetMuscles.some(m => m.toLowerCase().includes(q))))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [exercises, deferred, type]);

    if (exercises.length === 0) return <p className="docs-note">{t("Loading your exercises…")}</p>;

    return (
        <div className="docs-exercises">
            <div className="docs-exercises-bar">
                <Input type="search" placeholder={t("Name or muscle")} value={query} onChange={e => { setQuery(e.target.value); setLimit(PAGE); }} aria-label={t("Search exercises")} />
                <Select aria-label={t("Type")} value={type} onChange={entry => { setType(entry as typeof type); setLimit(PAGE); }}
                    options={[{ value: "All", label: t("All types") }, { value: "Strength", label: t("Strength") }, { value: "Cardio", label: t("Cardio") }, { value: "Plyometric", label: t("Plyometric") }]} />
                <Button icon={<Download size={14} />} onClick={() => downloadBlob(exercisesCsv(exercises), "bloom-exercises.csv")}>{t("Download all")}</Button>
            </div>

            <div className="docs-table-wrap" tabIndex={0} role="region" aria-label={t("Exercises")}>
                <table className="docs-table">
                    <thead><tr><th>{t("Name")}</th><th>{t("Type")}</th><th>{t("Target muscles")}</th></tr></thead>
                    <tbody>
                        {filtered.slice(0, limit).map(e => (
                            <tr key={e.id}>
                                <td>{e.name}{e.isCustom && <span className="docs-req">{" "}{t("yours")}</span>}</td>
                                <td className="docs-type">{e.type}</td>
                                <td>{e.targetMuscles.join(", ")}</td>
                            </tr>
                        ))}
                        {filtered.length === 0 && <tr><td colSpan={3}>{t("No exercises match.")}</td></tr>}
                    </tbody>
                </table>
            </div>
            <div className="docs-exercises-foot">
                <span className="docs-note">{t("{count} of {count2} exercises", { count: filtered.length, count2: exercises.length })}</span>
                {filtered.length > limit && <Button variant="soft" onClick={() => setLimit(l => l + PAGE)}>{t("Show more")}</Button>}
            </div>
        </div>
    );
}

export default ExerciseList;
