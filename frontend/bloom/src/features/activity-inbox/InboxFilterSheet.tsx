import { useId, type RefObject } from "react";
import Sheet from "../../components/ui/Sheet.tsx";
import Chip from "../../components/ui/Chip.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import { useToast } from "../../context/ToastContext.tsx";
import { setGoogleExerciseRules } from "../google-health/api.ts";
import type { InboxActivityData } from "./api.ts";
import { KIND_LABELS, NO_FILTERS, activeCount, available, sourceLabel, toggle, type InboxFilters, type InboxRange } from "./inboxFilters.ts";

const RANGES: { value: InboxRange; label: string }[] = [
    { value: "any", label: "Any" },
    { value: "7", label: "7 days" },
    { value: "30", label: "30 days" },
];

const numberOrNull = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Math.max(0, Number(v)));

/** What to show: the sheet (a bottom sheet on phones, a popover above) with only the filters that would tell these workouts apart. */
function InboxFilterSheet({ anchor, items, filters, onChange, onClose, onError }: {
    anchor: RefObject<HTMLElement | null>;
    items: InboxActivityData[];
    filters: InboxFilters;
    onChange: (next: InboxFilters) => void;
    onClose: () => void;
    onError: (message: string) => void;
}) {
    const id = useId();
    const { showToast } = useToast();
    const options = available(items);
    const set = (patch: Partial<InboxFilters>) => onChange({ ...filters, ...patch });

    // Rules know a kind and a length, and only Google Health has them today.
    const canMakeRule = filters.sources.length === 1 && filters.sources[0] === "google-health" && (filters.kinds.length > 0 || filters.minMinutes !== null);
    async function makeRule() {
        try {
            await setGoogleExerciseRules({ mode: "Auto", minMinutes: filters.minMinutes ?? 0, categories: filters.kinds });
            showToast({ message: "Matching Google Health workouts will be logged at once from now on." });
            onClose();
        } catch {
            onError("Couldn't save the rule.");
        }
    }

    return (
        <Sheet title="Filters" anchor={anchor} onClose={onClose} width={22}>
            <div className="inbox-filters">
                {options.sources.length > 1 && (
                    <div className="inbox-field" role="group" aria-label="Source">
                        <span className="inbox-field-label">Source</span>
                        <div className="inbox-chips">
                            {options.sources.map(s => <Chip key={s} selected={filters.sources.includes(s)} onClick={() => set({ sources: toggle(filters.sources, s) })}>{sourceLabel(s)}</Chip>)}
                        </div>
                    </div>
                )}
                {options.kinds.length > 1 && (
                    <div className="inbox-field" role="group" aria-label="Kind">
                        <span className="inbox-field-label">Kind</span>
                        <div className="inbox-chips">
                            {options.kinds.map(k => <Chip key={k} selected={filters.kinds.includes(k)} onClick={() => set({ kinds: toggle(filters.kinds, k) })}>{KIND_LABELS[k] ?? k}</Chip>)}
                        </div>
                    </div>
                )}
                <div className="inbox-field">
                    <span className="inbox-field-label">Date</span>
                    <Segmented label="Date" size="sm" options={RANGES} value={filters.range} onChange={range => set({ range })} />
                </div>
                <div className="inbox-row">
                    <div className="inbox-field">
                        <label className="inbox-field-label" htmlFor={`${id}-min`}>Shortest (min)</label>
                        <input id={`${id}-min`} type="number" inputMode="numeric" min={0} placeholder="0" value={filters.minMinutes ?? ""} onChange={e => set({ minMinutes: numberOrNull(e.target.value) })} />
                    </div>
                    <div className="inbox-field">
                        <label className="inbox-field-label" htmlFor={`${id}-max`}>Longest (min)</label>
                        <input id={`${id}-max`} type="number" inputMode="numeric" min={0} placeholder="Any" value={filters.maxMinutes ?? ""} onChange={e => set({ maxMinutes: numberOrNull(e.target.value) })} />
                    </div>
                </div>
                {options.hasDistance && (
                    <div className="inbox-field">
                        <label className="inbox-field-label" htmlFor={`${id}-km`}>Shortest distance (km)</label>
                        <input id={`${id}-km`} type="number" inputMode="decimal" min={0} step="any" placeholder="0" value={filters.minKm ?? ""} onChange={e => set({ minKm: numberOrNull(e.target.value) })} />
                    </div>
                )}
                {(options.hasOverlaps || options.hasHeartRate) && (
                    <div className="inbox-chips">
                        {options.hasOverlaps && <Chip selected={filters.overlapsOnly} onClick={() => set({ overlapsOnly: !filters.overlapsOnly })}>Overlaps a logged workout</Chip>}
                        {options.hasHeartRate && <Chip selected={filters.hasHeartRate} onClick={() => set({ hasHeartRate: !filters.hasHeartRate })}>Has heart rate</Chip>}
                    </div>
                )}
                <div className="inbox-filter-foot">
                    <button type="button" className="inbox-text-btn" disabled={activeCount(filters) === 0} onClick={() => onChange(NO_FILTERS)}>Reset</button>
                    {canMakeRule && <button type="button" className="inbox-text-btn" onClick={makeRule}>Log matching Google Health workouts automatically</button>}
                </div>
            </div>
        </Sheet>
    );
}

export default InboxFilterSheet;
