import EmptyState from "../../../components/ui/EmptyState.tsx";
import LoadFailed from "../../../components/ui/LoadFailed.tsx";
import { useState } from "react";
import type { WorkoutTemplate } from "../api.ts";
import { type FilterType, dominantType, matchesFilter } from "../templateUtils.ts";
import { mainDiscipline } from "../../../utils/workoutUtils.ts";
import type { Exercise } from "../../exercises/api.ts";
import TemplateSidebarCard from "./TemplateSidebarCard.tsx";
import { SearchField } from "../../../components/ui/Toolbar.tsx";
import FilterMenu from "../../../components/ui/FilterMenu.tsx";
import SidebarSkeleton from "../../../components/general/SidebarSkeleton.tsx";
import {t} from "../../../i18n/index.ts";

const FILTERS: FilterType[] = ["Strength", "Cardio", "Plyometric"];

interface TemplateSideBarProps {
    templates: WorkoutTemplate[];
    /** By id: tells a run from a ride for the icons. */
    exercises: Record<string, Exercise>;
    selectedId: string | null;
    loading: boolean;
    failed?: boolean;
    onRetry: () => void;
    onSelect: (id: string) => void;
}

function TemplateSideBar({ templates, exercises, selectedId, loading, failed, onRetry, onSelect }: TemplateSideBarProps) {
    const [activeFilters, setActiveFilters] = useState<Set<FilterType>>(new Set());


    const [query, setQuery] = useState("");
    const q = query.trim().toLowerCase();
    const visible = templates.filter(entry =>
        (activeFilters.size === 0 || [...activeFilters].some(f => matchesFilter(entry, f)))
        && (!q || entry.name.toLowerCase().includes(q)));

    return (
        <aside className="feature-sidebar">
            <div className="feature-sidebar-header">
                <div className="feature-sidebar-tools">
                    <SearchField value={query} onChange={setQuery} placeholder={t("Search templates")} />
                    <FilterMenu iconOnly label={t("Type")} options={FILTERS.map(f => ({ value: f, label: f }))}
                        selected={[...activeFilters]} onChange={v => setActiveFilters(new Set(v))} />
                </div>
            </div>
            <div className="feature-sidebar-list" tabIndex={0} role="region" aria-label={t("Templates")}>
                {loading ? (
                    <SidebarSkeleton />
                ) : failed && templates.length === 0 ? (
                    <LoadFailed onRetry={onRetry}>{t("Couldn't load your templates.")}</LoadFailed>
                ) : visible.length === 0 ? (
                    templates.length === 0
                        ? <EmptyState ghost="rows" rows={4}>{t("No templates yet")}</EmptyState>
                        : <EmptyState>{t("No templates match.")}</EmptyState>
                ) : (
                    visible.map(entry => (
                        <TemplateSidebarCard
                            key={entry.id}
                            template={entry}
                            kind={dominantType(entry)}
                            discipline={mainDiscipline(entry.exercises, exercises)}
                            isActive={entry.id === selectedId}
                            onSelect={() => onSelect(entry.id)}
                        />
                    ))
                )}
            </div>
        </aside>
    );
}

export default TemplateSideBar;