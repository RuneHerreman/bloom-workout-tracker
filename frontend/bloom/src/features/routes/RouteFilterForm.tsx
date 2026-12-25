import type { ReactNode } from "react";
import Button from "../../components/ui/Button.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Select from "../../components/ui/Select.tsx";
import { NO_FILTERS, isFiltered, type FilterOptions, type RouteFilters } from "./routeFilters.ts";
import DatePicker from "../../components/ui/DatePicker.tsx";
import {t} from "../../i18n/index.ts";

interface Props {
    filters: RouteFilters;
    options: FilterOptions;
    onChange: (next: RouteFilters) => void;
    /** The primary action right of Reset (the phone sheet's "Show n activities"). */
    action?: ReactNode;
}

/** Sport, period, gear and distance. Shared by the side panel and the phone's bottom sheet. */
export default function RouteFilterForm({ filters, options, onChange, action }: Props) {
    const set = (patch: Partial<RouteFilters>) => onChange({ ...filters, ...patch });

    return (
        <form className="rx-filters" aria-label={t("Route filters")} onSubmit={e => e.preventDefault()}>
            <Field label={t("Sport")}>
                <Select value={filters.sport} onChange={v => set({ sport: v })}>
                    <option value="">{t("All sports")}</option>
                    {options.sports.map(s => <option key={s} value={s}>{s}</option>)}
                </Select>
            </Field>

            <Field label={t("Period")}>
                <Select value={filters.period} onChange={v => set({ period: v })}>
                    <option value="all">{t("All time")}</option>
                    <option value="12m">{t("Last 12 months")}</option>
                    {options.years.map(y => <option key={y} value={String(y)}>{y}</option>)}
                    <option value="custom">{t("Custom range")}</option>
                </Select>
            </Field>

            {filters.period === "custom" && (
                <FieldGrid>
                    <Field label={t("From")}>
                        <DatePicker value={filters.from} max={filters.to || undefined} onChange={v => set({ from: v })} />
                    </Field>
                    <Field label={t("To")}>
                        <DatePicker value={filters.to} min={filters.from || undefined} onChange={v => set({ to: v })} />
                    </Field>
                </FieldGrid>
            )}

            {options.gear.length > 0 && (
                <Field label={t("Gear")}>
                    <Select value={filters.gear} onChange={v => set({ gear: v })}>
                        <option value="">{t("Any gear")}</option>
                        {options.gear.map(g => <option key={g} value={g}>{g}</option>)}
                    </Select>
                </Field>
            )}

            <div className="rx-distance">
                <Field label={t("Min distance")}>
                    <Input type="number" inputMode="decimal" min={0} step="any" placeholder="0" suffix="km"
                        value={filters.minKm} onChange={e => set({ minKm: e.target.value })} />
                </Field>
                <Field label={t("Max distance")}>
                    <Input type="number" inputMode="decimal" min={0} step="any" placeholder={t("Any")} suffix="km"
                        value={filters.maxKm} onChange={e => set({ maxKm: e.target.value })} />
                </Field>
            </div>

            <SheetActions>
                <Button size={action ? "md" : "sm"} variant="ghost" disabled={!isFiltered(filters)} onClick={() => onChange(NO_FILTERS)}>
                    {t("Reset filters")}
                </Button>
                {action}
            </SheetActions>
        </form>
    );
}
