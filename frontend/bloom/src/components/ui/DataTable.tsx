import { useMemo, useRef, useState, type ReactNode } from "react";
import {
    flexRender, getCoreRowModel, getFacetedRowModel, getFacetedUniqueValues, getFilteredRowModel, getPaginationRowModel,
    getSortedRowModel, useReactTable,
    type ColumnDef, type ColumnFiltersState, type FilterFn, type Row, type RowData, type RowSelectionState, type SortingState,
    type Table, type VisibilityState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowDownUp, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Columns3, ListChecks, ListFilter, X } from "../icons/index.tsx";
import Chip from "./Chip.tsx";
import Sheet from "./Sheet.tsx";
import Button from "./Button.tsx";
import Checkbox from "./Checkbox.tsx";
import EmptyState from "./EmptyState.tsx";
import FilterMenu from "./FilterMenu.tsx";
import { SearchField } from "./Toolbar.tsx";
import "./ui.css";
import {t} from "../../i18n/index.ts";

declare module "@tanstack/react-table" {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    interface ColumnMeta<TData extends RowData, TValue> {
        /** The column's name in the Columns menu and facet filters (defaults to a string header). */
        label?: string;
        /** Numbers line up to the right, and so does their header. */
        align?: "end";
        /** Drops out below this width: `md` is 768px, `sm` is 480px. */
        hideBelow?: "md" | "sm";
        /** The row's name: it grows, clamps at two lines and is never hidden. */
        primary?: boolean;
        /** Not shown: a column that only exists to filter by (a facet). */
        hidden?: boolean;
        /** A muted second line under the cell. */
        sub?: (row: TData) => ReactNode;
        /** The Sort menu's names for both directions, lowest first ("Oldest first", "Newest first"). */
        sortLabels?: [string, string];
    }
}

/** A column list for `DataTable`; each column's value type is its own, so the list is typed loosely (TanStack's advice). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Columns<T> = ColumnDef<T, any>[];

/** Filter by a set of picked values (the faceted filter buttons). */
const inSet: FilterFn<unknown> = (row, id, picked: unknown[]) => !picked?.length || picked.includes(row.getValue(id));

interface DataTableProps<T> {
    columns: Columns<T>;
    data: T[];
    getRowId: (row: T) => string;
    /** Names the table for screen readers ("Lifts"). */
    label: string;
    /** "lifts": the footer's count. */
    noun?: string;
    /** A search box over every column. */
    search?: string;
    /** Filter buttons with counts, one per column id (shadcn's faceted filter). */
    facets?: { column: string; label: string }[];
    /** A Columns menu to hide columns that can hide (`enableHiding`, on by default except the primary). */
    columnPicker?: boolean;
    /** More controls at the end of the toolbar. */
    toolbarEnd?: ReactNode;
    /** Row checkboxes; while rows are picked the toolbar becomes a bar with these actions. */
    bulkActions?: (rows: T[], clear: () => void) => ReactNode;
    /** A `Menu` or buttons at the end of each row; with a mouse they show on hover. */
    rowActions?: (row: T) => ReactNode;
    /** Row actions always show, not only on hover: for lists whose job is to act on each row (an inbox). */
    actionsAlways?: boolean;
    onRowClick?: (row: T) => void;
    initialSort?: SortingState;
    /** Rows per page; more rows get the pager (with a rows-per-page picker). */
    pageSize?: number;
    loading?: boolean;
    /** Shown when there is no data at all (not when filters hide every row). */
    empty?: ReactNode;
    /** `compact`: 40px rows; default 48px. */
    density?: "compact";
    /** Scroll inside the table past this height with the header pinned ("28rem"). */
    maxHeight?: string;
    /**
     * List layout: each row is this (no column headers), between its checkbox and its actions, and sorting moves to a
     * Sort menu in the toolbar. For lists you act on (an inbox) rather than compare across columns.
     * `grouped`: the rows sit under `groupBy` headings now (sorted by that column), so the row can leave that part out.
     */
    renderRow?: (row: T, context: { grouped: boolean }) => ReactNode;
    /** List layout: a heading over each run of rows with the same label, while sorted by `column` ("Saturday 12 December"). */
    groupBy?: { column: string; label: (row: T) => string };
    /** List layout: what starts each row (an icon); with `bulkActions` it turns into the row's checkbox on hover or tap. */
    rowLead?: (row: T) => ReactNode;
}

/**
 * Bloom's data table: TanStack Table for the logic (sorting, search, faceted filters, selection, pagination, column
 * visibility) in the layout of shadcn/ui's data table, styled with Bloom's tokens and components.
 */
function DataTable<T>({ columns, data, getRowId, label, noun = t("rows"), search, facets, columnPicker, toolbarEnd, bulkActions,
    rowActions, actionsAlways, onRowClick, initialSort = [], pageSize, loading, empty, density, maxHeight, renderRow, groupBy, rowLead }: DataTableProps<T>) {
    const [sorting, setSorting] = useState<SortingState>(initialSort);
    const [globalFilter, setGlobalFilter] = useState("");
    const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() =>
        Object.fromEntries(columns.filter(c => c.meta?.hidden && c.id).map(c => [c.id!, false])));
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: pageSize ?? 10_000 });

    const allColumns = useMemo<Columns<T>>(() => {
        const cols = columns.map(c => ({
            ...c,
            enableHiding: c.meta?.primary ? false : c.enableHiding,
            filterFn: facets?.some(f => f.column === (c.id ?? (c as { accessorKey?: string }).accessorKey)) ? (inSet as FilterFn<T>) : c.filterFn,
        })) as Columns<T>;
        if (bulkActions) cols.unshift({
            id: "_select",
            enableSorting: false,
            enableHiding: false,
            header: ({ table }) => (
                <label className="ui-table-hit"><Checkbox aria-label={t("Select all")} checked={table.getIsAllPageRowsSelected()}
                    ref={el => { if (el) el.indeterminate = table.getIsSomePageRowsSelected(); }}
                    onChange={e => table.toggleAllPageRowsSelected(e.target.checked)} /></label>
            ),
            cell: ({ row }) => <label className="ui-table-hit"><Checkbox aria-label={t("Select {value}", { value: rowName(columns, row) })} checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} /></label>,
        });
        if (rowActions) cols.push({ id: "_actions", enableSorting: false, enableHiding: false, header: () => <span className="sr-only">{t("Actions")}</span>, cell: ({ row }) => <div>{rowActions(row.original)}</div> });
        return cols;
    }, [columns, facets, bulkActions, rowActions]);

    // TanStack returns a mutable table object; the React Compiler must not memoise around it (it says so itself).
    // eslint-disable-next-line react-hooks/incompatible-library
    const table = useReactTable({
        data,
        columns: allColumns,
        getRowId,
        state: { sorting, globalFilter, columnFilters, columnVisibility, rowSelection, pagination },
        onSortingChange: setSorting,
        onGlobalFilterChange: setGlobalFilter,
        onColumnFiltersChange: setColumnFilters,
        onColumnVisibilityChange: setColumnVisibility,
        onRowSelectionChange: setRowSelection,
        onPaginationChange: setPagination,
        enableRowSelection: !!bulkActions,
        autoResetPageIndex: true,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getFacetedRowModel: getFacetedRowModel(),
        getFacetedUniqueValues: getFacetedUniqueValues(),
        getPaginationRowModel: pageSize ? getPaginationRowModel() : undefined,
    });

    const picked = table.getSelectedRowModel().rows;
    const filtered = globalFilter !== "" || columnFilters.length > 0;
    const resetFilters = () => { setGlobalFilter(""); setColumnFilters([]); };
    const clearSelection = () => setRowSelection({});
    const rows = table.getRowModel().rows;
    const total = data.length;
    const matching = table.getFilteredRowModel().rows.length;
    const cls = ["ui-table", density === "compact" && "compact", picked.length > 0 && "picking", actionsAlways && "actions-always"].filter(Boolean).join(" ");

    if (!loading && total === 0 && empty) return <div className="ui-table-empty">{empty}</div>;

    const list = !!renderRow;
    const hasToolbar = search || facets?.length || columnPicker || toolbarEnd || list;
    // Everything is on screen: you can see how many there are. Screen readers still hear it.
    const countShows = picked.length > 0 || matching !== total || (!!pageSize && matching > pageSize);
    return (
        <div className="ui-table-wrap">
            {picked.length > 0 && bulkActions ? (
                <div className="ui-table-bar bulk" role="toolbar" aria-label={t("Selected {value}", { value: label.toLowerCase() })}>
                    {/* The box picks every matching row, on every page, or none. */}
                    <span className="ui-table-picked" aria-live="polite">
                        <Checkbox label={t("{count} of {matching} selected", { count: picked.length, matching })} checked={table.getIsAllRowsSelected()}
                            ref={el => { if (el) el.indeterminate = table.getIsSomeRowsSelected() && !table.getIsAllRowsSelected(); }}
                            onChange={e => table.toggleAllRowsSelected(e.target.checked)} />
                    </span>
                    {bulkActions(picked.map(r => r.original), clearSelection)}
                    <Button variant="ghost" size="sm" iconOnly label={t("Clear selection")} icon={<X aria-hidden />} onClick={clearSelection} />
                </div>
            ) : hasToolbar && (
                <div className="ui-table-bar">
                    {search && <SearchField value={globalFilter} onChange={setGlobalFilter} placeholder={search} />}
                    {/* On phones the chips sit in one row that scrolls sideways instead of wrapping onto several lines. */}
                    <span className="ui-table-chips">
                        {list ? !!facets?.length && <FacetsMenu table={table} facets={facets} />
                            : facets?.map(f => <Facet key={f.column} table={table} column={f.column} label={f.label} />)}
                        {filtered && !list && <Button variant="ghost" iconEnd={<X aria-hidden />} onClick={resetFilters}>{t("Reset")}</Button>}
                        <span className="ui-table-bar-end">
                            {toolbarEnd}
                            {list && bulkActions && matching > 1 && (
                                <Button variant="ghost" icon={<ListChecks aria-hidden />} onClick={() => table.toggleAllRowsSelected(true)}>{t("Select all")}</Button>
                            )}
                            {list && <SortMenu table={table} />}
                            {columnPicker && <ColumnsMenu table={table} />}
                        </span>
                    </span>
                </div>
            )}

            {list && facets && columnFilters.length > 0 && picked.length === 0 && <ActiveFilters table={table} facets={facets} onReset={resetFilters} />}
            {list ? (
                <ListBody table={table} rows={rows} loading={loading} pageSize={pageSize} noun={noun} filtered={filtered} resetFilters={resetFilters}
                    renderRow={renderRow} groupBy={groupBy} rowLead={rowLead} selectable={!!bulkActions} picking={picked.length > 0} rowActions={rowActions}
                    actionsAlways={actionsAlways} onRowClick={onRowClick} label={label} columns={columns} />
            ) : (
            <div className={`ui-table-scroll${maxHeight ? " pinned" : ""}`} style={maxHeight ? { maxHeight } : undefined} tabIndex={0} role="region" aria-label={label}>
                <table className={cls} aria-busy={loading || undefined}>
                    <thead>
                        {table.getHeaderGroups().map(g => (
                            <tr key={g.id}>
                                {g.headers.map(h => {
                                    const meta = h.column.columnDef.meta;
                                    const sorted = h.column.getIsSorted();
                                    return (
                                        <th key={h.id} scope="col" className={cellClass(h.column.id, meta)}
                                            aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}>
                                            {h.isPlaceholder ? null : h.column.getCanSort() ? (
                                                <button type="button" className={`ui-table-sort${sorted ? " on" : ""}`} onClick={h.column.getToggleSortingHandler()}>
                                                    <span>{flexRender(h.column.columnDef.header, h.getContext())}</span>
                                                    {sorted === "asc" ? <ArrowUp aria-hidden /> : sorted === "desc" ? <ArrowDown aria-hidden /> : <ArrowDownUp aria-hidden className="ui-table-sort-hint" />}
                                                </button>
                                            ) : <span className="ui-table-th">{flexRender(h.column.columnDef.header, h.getContext())}</span>}
                                        </th>
                                    );
                                })}
                            </tr>
                        ))}
                    </thead>
                    <tbody>
                        {loading ? Array.from({ length: Math.min(pageSize ?? 5, 6) }, (_, i) => (
                            <tr key={i} className="skeleton" aria-hidden>
                                {table.getVisibleLeafColumns().map(c => <td key={c.id} className={cellClass(c.id, c.columnDef.meta)}>{c.id.startsWith("_") ? null : <span className="ui-table-bone" />}</td>)}
                            </tr>
                        )) : rows.length === 0 ? (
                            <tr className="ui-table-none">
                                <td colSpan={table.getVisibleLeafColumns().length}>
                                    <EmptyState variant="block" action={filtered && <Button variant="link" onClick={resetFilters}>{t("Reset filters")}</Button>}>{t("No {noun} match", { noun })}</EmptyState>
                                </td>
                            </tr>
                        ) : rows.map(row => (
                            <tr key={row.id} data-state={row.getIsSelected() ? "selected" : undefined} className={onRowClick ? "clickable" : undefined}
                                onClick={onRowClick ? e => { if (!(e.target as HTMLElement).closest("button, a, input, label, select")) onRowClick(row.original); } : undefined}>
                                {row.getVisibleCells().map(cell => {
                                    const meta = cell.column.columnDef.meta;
                                    const value = flexRender(cell.column.columnDef.cell, cell.getContext());
                                    const blank = cell.getValue() == null && !cell.column.columnDef.cell && !cell.column.id.startsWith("_");
                                    const sub = meta?.sub?.(row.original);
                                    return (
                                        <td key={cell.id} className={cellClass(cell.column.id, meta)}>
                                            {blank ? <span className="ui-table-blank">—</span>
                                                : meta?.primary || sub != null
                                                    ? <span className="ui-table-stack"><span className={meta?.primary ? "ui-table-primary" : undefined}>{value}</span>{sub != null && sub !== "" && <span className="ui-table-sub">{sub}</span>}</span>
                                                    : value}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            )}

            {!loading && (
                <div className={countShows ? "ui-table-foot" : "sr-only"}>
                    <span aria-live="polite">
                        {bulkActions && picked.length > 0 ? t("{count} of {matching} selected", { count: picked.length, matching })
                            : matching === total ? `${total} ${noun}` : t("{matching} of {total} {noun}", { matching, total, noun })}
                    </span>
                    {pageSize && matching > pageSize && <Pager table={table} options={[pageSize, pageSize * 2, pageSize * 5]} />}
                </div>
            )}
        </div>
    );

}

/** The row's name, from its primary column: for the checkbox's accessible name. */
function rowName<T>(columns: Columns<T>, row: Row<T>) {
    const primary = columns.find(c => c.meta?.primary);
    const id = primary && (primary.id ?? (primary as { accessorKey?: string }).accessorKey);
    return id ? String(row.getValue(id)) : row.id;
}

/** A filter button for one column: its values with counts, several at once (shadcn's DataTableFacetedFilter). */
function Facet<T>({ table, column, label }: { table: Table<T>; column: string; label: string }) {
    const col = table.getColumn(column);
    if (!col) return null;
    const counts = col.getFacetedUniqueValues();
    const options = [...counts.keys()].filter(v => v != null && v !== "").sort().map(v => ({ value: String(v), label: String(v), count: counts.get(v) }));
    const picked = (col.getFilterValue() as string[] | undefined) ?? [];
    return <FilterMenu label={label} options={options} selected={picked} onChange={v => col.setFilterValue(v.length ? v : undefined)} />;
}

/** Which columns show (shadcn's DataTableViewOptions). */
function ColumnsMenu<T>({ table }: { table: Table<T> }) {
    const cols = table.getAllLeafColumns().filter(c => c.getCanHide() && !c.columnDef.meta?.hidden);
    const name = (c: (typeof cols)[number]) => c.columnDef.meta?.label ?? (typeof c.columnDef.header === "string" ? c.columnDef.header : c.id);
    return (
        <FilterMenu label={t("Columns")} plain icon={<Columns3 aria-hidden />} options={cols.map(c => ({ value: c.id, label: name(c) }))}
            selected={cols.filter(c => c.getIsVisible()).map(c => c.id)}
            onChange={on => cols.forEach(c => c.toggleVisibility(on.includes(c.id)))} />
    );
}

/** Rows per page, "Page 2 of 5" and first/previous/next/last (shadcn's DataTablePagination). */
function Pager<T>({ table, options }: { table: Table<T>; options: number[] }) {
    const { pageIndex, pageSize } = table.getState().pagination;
    return (
        <span className="ui-table-pager">
            <span className="ui-table-per-page">
                <FilterMenu single setting label={t("Rows")} icon={null} options={options.map(n => ({ value: String(n), label: String(n) }))}
                    selected={[String(pageSize)]} onChange={v => { if (v[0]) table.setPageSize(Number(v[0])); }} />
            </span>
            <span className="ui-table-page"><span className="sr-only">{t("Page")}{" "}</span>{pageIndex + 1}/{table.getPageCount()}</span>
            <Button variant="ghost" size="sm" iconOnly label={t("First page")} icon={<ChevronsLeft aria-hidden />} className="hide-sm" disabled={!table.getCanPreviousPage()} onClick={() => table.firstPage()} />
            <Button variant="ghost" size="sm" iconOnly label={t("Previous page")} icon={<ChevronLeft aria-hidden />} disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()} />
            <Button variant="ghost" size="sm" iconOnly label={t("Next page")} icon={<ChevronRight aria-hidden />} disabled={!table.getCanNextPage()} onClick={() => table.nextPage()} />
            <Button variant="ghost" size="sm" iconOnly label={t("Last page")} icon={<ChevronsRight aria-hidden />} className="hide-sm" disabled={!table.getCanNextPage()} onClick={() => table.lastPage()} />
        </span>
    );
}

/** The list layout's one Filter button: every facet in one sheet, a section each, values with counts. */
function FacetsMenu<T>({ table, facets }: { table: Table<T>; facets: { column: string; label: string }[] }) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLButtonElement>(null);
    const active = facets.reduce((n, f) => n + (((table.getColumn(f.column)?.getFilterValue() as string[] | undefined)?.length) ?? 0), 0);
    return (
        <>
            <button ref={ref} type="button" className={`ui-btn secondary ui-filter${active ? " active" : ""}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                <ListFilter aria-hidden />
                <span className="ui-btn-label">{t("Filter")}{active > 0 && <span className="ui-filter-value"> · {active}</span>}</span>
                <ChevronDown aria-hidden />
            </button>
            {open && (
                <Sheet title={t("Filter")} anchor={ref} onClose={() => setOpen(false)} width={17} menu>
                    {facets.map(f => {
                        const col = table.getColumn(f.column);
                        if (!col) return null;
                        const counts = col.getFacetedUniqueValues();
                        const picked = (col.getFilterValue() as string[] | undefined) ?? [];
                        const values = [...counts.keys()].filter(v => v != null && v !== "").map(String).sort();
                        return (
                            <div key={f.column} className="ui-facets-group" role="group" aria-label={f.label}>
                                <span className="ui-facets-title">{f.label}</span>
                                <ul className="ui-menu-list">
                                    {values.map(v => {
                                        const on = picked.includes(v);
                                        return (
                                            <li key={v}>
                                                <button type="button" className="ui-menu-item" role="checkbox" aria-checked={on}
                                                    onClick={() => { const next = on ? picked.filter(p => p !== v) : [...picked, v]; col.setFilterValue(next.length ? next : undefined); }}>
                                                    <span className={`ui-menu-check${on ? " on" : ""}`} aria-hidden>{on && <Check size={12} />}</span>
                                                    <span className="ui-menu-label">{v}</span>
                                                    <span className="ui-menu-count">{counts.get(v)}</span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        );
                    })}
                    {active > 0 && <button type="button" className="ui-menu-clear" onClick={() => table.resetColumnFilters()}><span className="ui-label">{t("Clear all")}</span></button>}
                </Sheet>
            )}
        </>
    );
}

/** The filters that are on, as chips that take themselves off. */
function ActiveFilters<T>({ table, facets, onReset }: { table: Table<T>; facets: { column: string; label: string }[]; onReset: () => void }) {
    const chips = facets.flatMap(f => {
        const col = table.getColumn(f.column);
        const picked = (col?.getFilterValue() as string[] | undefined) ?? [];
        return picked.map(v => ({ key: `${f.column}:${v}`, label: v, remove: () => { const next = picked.filter(p => p !== v); col!.setFilterValue(next.length ? next : undefined); } }));
    });
    return (
        <div className="ui-table-active" aria-label={t("Filters on")}>
            {chips.map(c => <Chip key={c.key} selected onClick={c.remove} icon={<X aria-hidden />}>{c.label}</Chip>)}
            {chips.length > 1 && <Button variant="link" size="sm" onClick={onReset}>{t("Clear all")}</Button>}
        </div>
    );
}

/** Sorting for the list layout: every sortable column, both ways, as one choice. */
function SortMenu<T>({ table }: { table: Table<T> }) {
    const cols = table.getAllLeafColumns().filter(c => c.getCanSort() && !c.id.startsWith("_"));
    if (!cols.length) return null;
    const name = (c: (typeof cols)[number]) => c.columnDef.meta?.label ?? (typeof c.columnDef.header === "string" ? c.columnDef.header : c.id);
    const options = cols.flatMap(c => {
        const [asc, desc] = c.columnDef.meta?.sortLabels ?? [t("{value}, low to high", { value: name(c) }), t("{value}, high to low", { value: name(c) })];
        return [{ value: `${c.id}:desc`, label: desc }, { value: `${c.id}:asc`, label: asc }];
    });
    const s = table.getState().sorting[0];
    return (
        <FilterMenu single setting label={t("Sort")} icon={<ArrowDownUp aria-hidden />} options={options} selected={s ? [`${s.id}:${s.desc ? "desc" : "asc"}`] : []}
            onChange={v => { if (!v[0]) return; const [id, dir] = v[0].split(":"); table.setSorting([{ id, desc: dir === "desc" }]); }} />
    );
}

interface ListBodyProps<T> {
    table: Table<T>; rows: Row<T>[]; loading?: boolean; pageSize?: number; noun: string; filtered: boolean; resetFilters: () => void;
    renderRow: (row: T, context: { grouped: boolean }) => ReactNode; groupBy?: { column: string; label: (row: T) => string }; rowLead?: (row: T) => ReactNode; selectable: boolean; picking: boolean;
    rowActions?: (row: T) => ReactNode; actionsAlways?: boolean; onRowClick?: (row: T) => void; label: string; columns: Columns<T>;
}

/** The list layout's rows: checkbox, the row itself, then its actions; optional headings between groups. */
function ListBody<T>({ table, rows, loading, pageSize, noun, filtered, resetFilters, renderRow, groupBy, rowLead, selectable, picking, rowActions, actionsAlways, onRowClick, label, columns }: ListBodyProps<T>) {
    const cls = ["ui-list", picking && "picking", actionsAlways && "actions-always"].filter(Boolean).join(" ");
    if (loading) return (
        <ul className={cls} aria-busy aria-label={label}>
            {Array.from({ length: Math.min(pageSize ?? 5, 6) }, (_, i) => <li key={i} className="ui-list-row skeleton" aria-hidden><span className="ui-table-bone" /></li>)}
        </ul>
    );
    if (rows.length === 0) return <EmptyState variant="block" action={filtered && <Button variant="link" onClick={resetFilters}>{t("Reset filters")}</Button>}>{t("No {noun} match", { noun })}</EmptyState>;
    const grouped = groupBy && table.getState().sorting[0]?.id === groupBy.column;
    const headingOf = (i: number) => (grouped ? groupBy!.label(rows[i].original) : null);
    return (
        <ul className={cls} aria-label={label}>
            {rows.map((row, i) => {
                const heading = headingOf(i);
                const showHeading = heading != null && (i === 0 || heading !== headingOf(i - 1));
                return [
                    showHeading && <li key={`h-${heading}`} className="ui-list-group" aria-hidden>{heading}</li>,
                    <li key={row.id} data-state={row.getIsSelected() ? "selected" : undefined} className={`ui-list-row${onRowClick ? " clickable" : ""}`}
                        onClick={onRowClick ? e => { if (!(e.target as HTMLElement).closest("button, a, input, label, select")) onRowClick(row.original); } : undefined}>
                        {selectable && rowLead ? (
                            // The icon is the checkbox's label: hovering (or a pick elsewhere) swaps it for the box, a tap on it picks the row.
                            <label className="ui-list-lead">
                                <span className="ui-list-lead-icon" aria-hidden>{rowLead(row.original)}</span>
                                <Checkbox aria-label={t("Select {value}", { value: rowName(columns, row) })} checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />
                            </label>
                        ) : selectable ? <label className="ui-table-hit ui-list-check"><Checkbox aria-label={t("Select {value}", { value: rowName(columns, row) })} checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} /></label>
                            : rowLead && <span className="ui-list-lead" aria-hidden><span className="ui-list-lead-icon">{rowLead(row.original)}</span></span>}
                        <div className="ui-list-main">{renderRow(row.original, { grouped: !!grouped })}</div>
                        {rowActions && <div className="ui-list-actions">{rowActions(row.original)}</div>}
                    </li>,
                ];
            })}
        </ul>
    );
}

/** A number with its unit, the unit small and muted (as in MetricTile). */
export function Num({ value, unit }: { value: ReactNode; unit?: string }) {
    return <span className="ui-num">{value}{unit && <span className="ui-num-unit">{unit}</span>}</span>;
}

function cellClass(id: string, meta?: { align?: "end"; hideBelow?: "md" | "sm"; primary?: boolean }) {
    return [
        id === "_select" && "ui-table-check", id === "_actions" && "ui-table-actions",
        meta?.align === "end" && "end", meta?.hideBelow && `hide-${meta.hideBelow}`, meta?.primary && "primary",
    ].filter(Boolean).join(" ") || undefined;
}

export default DataTable;
