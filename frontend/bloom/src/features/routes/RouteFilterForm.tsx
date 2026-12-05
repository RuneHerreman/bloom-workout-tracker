import { useId } from "react";
import { NO_FILTERS, isFiltered, type FilterOptions, type RouteFilters } from "./routeFilters.ts";

interface Props {
    filters: RouteFilters;
    options: FilterOptions;
    onChange: (next: RouteFilters) => void;
}

/** Sport, period, gear and distance. Shared by the side panel and the phone's bottom sheet. */
export default function RouteFilterForm({ filters, options, onChange }: Props) {
    const id = useId();
    const set = (patch: Partial<RouteFilters>) => onChange({ ...filters, ...patch });

    return (
        <form className="rx-filters" aria-label="Route filters" onSubmit={e => e.preventDefault()}>
            <div className="rx-field">
                <label htmlFor={`${id}-sport`}>Sport</label>
                <select id={`${id}-sport`} value={filters.sport} onChange={e => set({ sport: e.target.value })}>
                    <option value="">All sports</option>
                    {options.sports.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
            </div>

            <div className="rx-field">
                <label htmlFor={`${id}-period`}>Period</label>
                <select id={`${id}-period`} value={filters.period} onChange={e => set({ period: e.target.value })}>
                    <option value="all">All time</option>
                    <option value="12m">Last 12 months</option>
                    {options.years.map(y => <option key={y} value={String(y)}>{y}</option>)}
                    <option value="custom">Custom range</option>
                </select>
            </div>

            {filters.period === "custom" && (
                <div className="rx-row">
                    <div className="rx-field">
                        <label htmlFor={`${id}-from`}>From</label>
                        <input id={`${id}-from`} type="date" value={filters.from} max={filters.to || undefined}
                            onChange={e => set({ from: e.target.value })} />
                    </div>
                    <div className="rx-field">
                        <label htmlFor={`${id}-to`}>To</label>
                        <input id={`${id}-to`} type="date" value={filters.to} min={filters.from || undefined}
                            onChange={e => set({ to: e.target.value })} />
                    </div>
                </div>
            )}

            {options.gear.length > 0 && (
                <div className="rx-field">
                    <label htmlFor={`${id}-gear`}>Gear</label>
                    <select id={`${id}-gear`} value={filters.gear} onChange={e => set({ gear: e.target.value })}>
                        <option value="">Any gear</option>
                        {options.gear.map(g => <option key={g} value={g}>{g}</option>)}
                    </select>
                </div>
            )}

            <fieldset className="rx-row rx-distance">
                <legend>Distance (km)</legend>
                <div className="rx-field">
                    <label htmlFor={`${id}-min`}>Min</label>
                    <input id={`${id}-min`} type="number" inputMode="decimal" min={0} step="any" placeholder="0"
                        value={filters.minKm} onChange={e => set({ minKm: e.target.value })} />
                </div>
                <div className="rx-field">
                    <label htmlFor={`${id}-max`}>Max</label>
                    <input id={`${id}-max`} type="number" inputMode="decimal" min={0} step="any" placeholder="Any"
                        value={filters.maxKm} onChange={e => set({ maxKm: e.target.value })} />
                </div>
            </fieldset>

            <button type="button" className="rx-reset" disabled={!isFiltered(filters)} onClick={() => onChange(NO_FILTERS)}>
                Reset filters
            </button>
        </form>
    );
}
