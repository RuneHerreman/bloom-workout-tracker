import { useState } from "react";
import type { WorkoutTemplate } from "../api.ts";
import { type FilterType, dominantType, matchesFilter } from "../templateUtils.ts";
import TemplateSidebarCard from "./TemplateSidebarCard.tsx";
import { SearchField } from "../../../components/ui/Toolbar.tsx";
import FilterMenu from "../../../components/ui/FilterMenu.tsx";
import SidebarSkeleton from "../../../components/general/SidebarSkeleton.tsx";
import {t} from "../../../i18n/index.ts";

const FILTERS: FilterType[] = ["Strength", "Cardio", "Plyometric"];

interface TemplateSideBarProps {
    templates: WorkoutTemplate[];
    selectedId: string | null;
    loading: boolean;
    onSelect: (id: string) => void;
}

function TemplateSideBar({ templates, selectedId, loading, onSelect }: TemplateSideBarProps) {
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
                    <SidebarSkeleton withHeader={false} />
                ) : visible.length === 0 ? (
                    <p className="feature-sidebar-empty">
                        {templates.length === 0 ? t("No templates yet — create one to plan your sessions.") : t("No templates match.")}
                    </p>
                ) : (
                    visible.map(entry => (
                        <TemplateSidebarCard
                            key={entry.id}
                            template={entry}
                            colorClass={dominantType(entry)}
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