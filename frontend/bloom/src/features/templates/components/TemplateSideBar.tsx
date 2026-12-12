import { useState } from "react";
import type { WorkoutTemplate } from "../api.ts";
import { type FilterType, dominantType, matchesFilter } from "../templateUtils.ts";
import TemplateSidebarCard from "./TemplateSidebarCard.tsx";
import { SearchField } from "../../../components/ui/Toolbar.tsx";
import FilterMenu from "../../../components/ui/FilterMenu.tsx";
import SidebarSkeleton from "../../../components/general/SidebarSkeleton.tsx";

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
    const visible = templates.filter(t =>
        (activeFilters.size === 0 || [...activeFilters].some(f => matchesFilter(t, f)))
        && (!q || t.name.toLowerCase().includes(q)));

    return (
        <aside className="feature-sidebar">
            <div className="feature-sidebar-header">
                <div className="feature-sidebar-title-row">
                    <span className="feature-sidebar-title">Your templates</span>
                    {!loading && (<span className="feature-sidebar-count">{templates.length}</span>)}
                </div>
                <div className="feature-sidebar-tools">
                    <SearchField value={query} onChange={setQuery} placeholder="Search templates" />
                    <FilterMenu iconOnly label="Type" options={FILTERS.map(f => ({ value: f, label: f }))}
                        selected={[...activeFilters]} onChange={v => setActiveFilters(new Set(v))} />
                </div>
            </div>
            <div className="feature-sidebar-list" tabIndex={0} role="region" aria-label="Templates">
                {loading ? (
                    <SidebarSkeleton withHeader={false} />
                ) : visible.length === 0 ? (
                    <p className="feature-sidebar-empty">
                        {templates.length === 0 ? "No templates yet — create one to plan your sessions." : "No templates match."}
                    </p>
                ) : (
                    visible.map(t => (
                        <TemplateSidebarCard
                            key={t.id}
                            template={t}
                            colorClass={dominantType(t)}
                            isActive={t.id === selectedId}
                            onSelect={() => onSelect(t.id)}
                        />
                    ))
                )}
            </div>
        </aside>
    );
}

export default TemplateSideBar;