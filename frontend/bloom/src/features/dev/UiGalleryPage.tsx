import { useCallback, useRef, useState, type ReactNode } from "react";
import { BookOpen, ChevronDown, Copy, Download, Dumbbell, Moon, Pencil, Plus, Ruler, Search, Settings2, Sun, Trash2, Upload } from "../../components/icons/index.tsx";
import Button from "../../components/ui/Button.tsx";
import Tooltip from "../../components/ui/Tooltip.tsx";
import Checkbox from "../../components/ui/Checkbox.tsx";
import DataTable, { Num, type Columns } from "../../components/ui/DataTable.tsx";
import InfoHint from "../../components/general/InfoHint.tsx";
import Field, { FieldGrid } from "../../components/ui/Field.tsx";
import Input from "../../components/ui/Input.tsx";
import Select from "../../components/ui/Select.tsx";
import Combobox from "../../components/ui/Combobox.tsx";
import Switch from "../../components/ui/Switch.tsx";
import SettingRow from "../../components/ui/SettingRow.tsx";
import EmptyState from "../../components/ui/EmptyState.tsx";
import KindIcon, { type TrainingKind } from "../../components/ui/KindIcon.tsx";
import InsightNote, { InsightNoteGone, InsightNoteLink, InsightReach, InsightThumbs } from "../../components/ui/InsightNote.tsx";
import Toolbar, { SearchField } from "../../components/ui/Toolbar.tsx";
import Badge from "../../components/ui/Badge.tsx";
import FilterMenu from "../../components/ui/FilterMenu.tsx";
import FiltersMenu from "../../components/ui/FiltersMenu.tsx";
import Menu from "../../components/ui/Menu.tsx";
import PageHeader from "../../components/ui/PageHeader.tsx";
import SectionHeader from "../../components/ui/SectionHeader.tsx";
import Card from "../../components/ui/Card.tsx";
import CardHeader from "../../components/ui/CardHeader.tsx";
import MetricTile, { SkeletonTile } from "../../components/ui/MetricTile.tsx";
import TileGrid from "../../components/ui/TileGrid.tsx";
import StatGrid from "../../components/ui/StatGrid.tsx";
import Legend from "../../components/ui/Legend.tsx";
import ChartReadout from "../../components/ui/ChartReadout.tsx";
import Sheet from "../../components/ui/Sheet.tsx";
import SheetActions from "../../components/ui/SheetActions.tsx";
import PeriodSwitcher from "../../components/ui/PeriodSwitcher.tsx";
import LoadFailed from "../../components/ui/LoadFailed.tsx";
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import Chip from "../../components/ui/Chip.tsx";
import AddChip from "../../components/ui/AddChip.tsx";
import DateButton from "../../components/ui/DateButton.tsx";
import DatePicker from "../../components/ui/DatePicker.tsx";
import ReorderList from "../../components/ui/ReorderList.tsx";
import MoreLink from "../../components/ui/MoreLink.tsx";
import InlineArrow from "../../components/ui/InlineArrow.tsx";
import Change from "../../components/ui/Change.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import Skeleton, { SkeletonChart, SkeletonText } from "../../components/general/Skeleton.tsx";
import TimeChart, { type ChartPoint, type ChartSeries } from "../../components/charts/TimeChart.tsx";
import type { ActivitySpan } from "../../components/charts/ActivityRow.tsx";
import ZoomStrip from "../../components/charts/ZoomStrip.tsx";
import Sparkline from "../../components/viz/Sparkline.tsx";
import MiniBars from "../../components/viz/MiniBars.tsx";
import TargetBar from "../../components/viz/TargetBar.tsx";
import { FoodIcon } from "../food/components/FoodIcon.tsx";
import { FoodName, KcalMark, MacroLine } from "../food/components/Macro.tsx";
import type { NutrientsData } from "../food/types.ts";
import { useDarkModeContext } from "../../context/DarkModeContext.tsx";
import "../../assets/css/insights-shared.css";
import "../../components/viz/viz.css";
import "../food/food.css";
import "../logbook/logbook.css";
import "../insights/metric/metric.css";
import "./ui-gallery.css";

const WEIGHT = [82.4, 82.1, 82.3, 81.9, 81.7, 81.8, 81.4, 81.2];
const WEIGHT_SERIES = [82.9, 82.8, 82.6, 82.5, 82.3, 82.2, 82.0, 81.9, 81.8, 81.6, 81.4, 81.2];
const WEEKS = [2, 3, 3, 1, 4, 3, 2, 3];
const LONG = "A very long exercise name that keeps going: Dumbbell Romanian Deadlift, Paused, Tempo 3-1-1";

/** One component in its states, on a labelled stage. */
function Demo({ name, note, children }: { name: string; note?: string; children: ReactNode }) {
    return (
        <section className="gallery-demo" aria-label={name}>
            <h3 className="gallery-demo-name">{name}{note && <span>{note}</span>}</h3>
            {children}
        </section>
    );
}

function InsightNotesDemo() {
    const [useful, setUseful] = useState<boolean | null>(null);
    const [gone, setGone] = useState(false);
    return (
        <div className="ui-notes">
            {gone
                ? <InsightNoteGone actions={<InsightNoteLink onClick={() => setGone(false)}>Undo</InsightNoteLink>}>Hidden until it changes.</InsightNoteGone>
                : <InsightNote meta="Early sign · 90% interval 1 to 3% stronger · 40 training days" onDismiss={() => setGone(true)} dismissLabel="Dismiss this insight"
                    actions={<><InsightNoteLink aria-haspopup="dialog">How do we know?</InsightNoteLink><InsightThumbs value={useful} onChange={setUseful} /></>}>
                    After an hour more sleep, your lifts were 2% stronger on average.
                </InsightNote>}
            <InsightReach icon={<Ruler size={16} />} label="What your data could have shown" title="Nothing found yet. The smallest link that would show:"
                items={["After an hour more sleep: about ±3%", "Training later than usual: about ±4%"]} />
            <InsightReach title="Insights can start after 6 more training days." />
        </div>
    );
}

function SheetDemo() {
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLButtonElement>(null);
    return (
        <>
            <button ref={anchor} type="button" className="gallery-btn" onClick={() => setOpen(o => !o)} aria-expanded={open}>Open the sheet</button>
            {open && (
                <Sheet title="Heart rate zones" anchor={anchor} onClose={() => setOpen(false)}>
                    <p>A bottom sheet at 768 px and below, above that a popover lined up with its button. Escape or a click outside closes it.</p>
                    <SheetActions>
                        <Button variant="danger-ghost">Delete</Button>
                        <Button variant="primary" onClick={() => setOpen(false)}>Save</Button>
                    </SheetActions>
                </Sheet>
            )}
        </>
    );
}

const WEEK = 7 * 24 * 3600 * 1000;
const DAY = 24 * 3600 * 1000;
const T0 = Date.UTC(2026, 9, 5);
const WEIGHT_POINTS: ChartPoint[] = WEIGHT_SERIES.map((v, i) => ({ t: T0 + i * WEEK, values: { trend: v, raw: v + (i % 2 ? 0.4 : -0.3) } }));
const WEIGHT_CHART: ChartSeries[] = [
    { key: "trend", label: "Trend", kind: "line", color: "var(--chart-1)", area: true },
    { key: "raw", label: "Weigh-ins", kind: "dots", color: "var(--chart-1)", quiet: true },
];
const MACRO_POINTS: ChartPoint[] = Array.from({ length: 14 }, (_, i) => ({ t: T0 + i * DAY, values: { protein: 120 + ((i * 37) % 50), fat: 220 + ((i * 53) % 90), carbs: 700 + ((i * 91) % 300) } }));
const MACRO_CHART: ChartSeries[] = [
    { key: "protein", label: "Protein", kind: "bars", color: "var(--macro-protein)", stack: "macros" },
    { key: "fat", label: "Fat", kind: "bars", color: "var(--macro-fat)", stack: "macros" },
    { key: "carbs", label: "Carbs", kind: "bars", color: "var(--macro-carbs)", stack: "macros" },
];
const dateLabel = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** The real `TimeChart` in the metric page's card: headline top left, chart, range tray, legend. */
function ChartCardDemo({ kind }: { kind: "weight" | "macros" }) {
    const [sel, setSel] = useState<number | null>(null);
    const [range, setRange] = useState("3M");
    const select = useCallback((i: number | null) => setSel(i), []);
    const weight = kind === "weight";
    const points = weight ? WEIGHT_POINTS : MACRO_POINTS;
    const p = sel === null ? null : points[sel];
    const kcal = (v: Record<string, number | null>) => Math.round((v.protein ?? 0) * 4 / 10 + (v.fat ?? 0) * 9 / 10 + (v.carbs ?? 0) * 4 / 10);
    return (
        <Card>
            <CardHeader title={weight ? "Weight" : "Calories"} subtitle={weight ? "Trend of your weigh-ins" : "Macros per day"} />
            <ChartReadout
                rest={weight ? { label: "Latest trend", value: "81.2", unit: "kg" } : { label: "Average", value: "2,140", unit: "kcal" }}
                side={weight ? { label: "Change", value: "-1.2 kg", tone: "good" } : undefined}
                hovered={p ? { label: dateLabel(p.t), value: weight ? (p.values.trend ?? 0).toFixed(1) : kcal(p.values).toLocaleString(), unit: weight ? "kg" : "kcal" } : null} />
            <TimeChart points={points} span={weight ? WEEK : DAY} series={weight ? WEIGHT_CHART : MACRO_CHART} target={weight ? 80 : null}
                fromZero={!weight} selected={sel} onSelect={select} label={weight ? "Weight, weekly" : "Calories, daily"} />
            <div className="metric-range-tray">
                <Segmented label="Range" fill value={range} onChange={setRange} options={["1W", "1M", "3M", "6M", "1Y"].map(r => ({ value: r, label: r }))} />
            </div>
            <Legend items={weight
                ? [{ label: "Trend", color: "var(--chart-1)" }, { label: "Weigh-ins", color: "var(--chart-1)" }, { label: "Goal 80 kg", color: "var(--chart-target)", kind: "dashed" as const }]
                : [{ label: "Protein", color: "var(--macro-protein)" }, { label: "Fat", color: "var(--macro-fat)" }, { label: "Carbs", color: "var(--macro-carbs)" }]} />
        </Card>
    );
}

/** A day of heart rate in five-minute slots with its activity row, and the zoom strip under it: drag a grip, the window, or tap a mark. */
const HR_DAY: ChartPoint[] = Array.from({ length: 288 }, (_, i) => {
    const h = i / 12, run = h >= 17 && h < 18.25;
    return { t: i, values: { v: Math.round(h < 7 || h > 23 ? 52 + 3 * Math.sin(i / 5) : run ? 145 + 10 * Math.sin(i / 3) : 72 + 8 * Math.sin(i / 9)) } };
});
const HR_ACTIVITIES: ActivitySpan[] = [
    { key: "n1", kind: "sleep", start: 0, end: 84, label: "Sleep, 23:20 to 07:00", href: "/insights/sleep" },
    { key: "w1", kind: "strength", start: 132, end: 150, label: "Push, 11:00 to 12:30", href: "/logbook" },
    { key: "r1", kind: "cardio", start: 204, end: 219, label: "Run, 17:00 to 18:15" },
    { key: "n2", kind: "sleep", start: 278, end: 288, label: "Sleep, 23:10 to 06:50" },
];
const slotTime = (i: number) => `${String(Math.floor(i / 12)).padStart(2, "0")}:${String((i % 12) * 5).padStart(2, "0")}`;
const HR_SERIES: ChartSeries[] = [{ key: "v", label: "Heart rate", kind: "line", color: "var(--chart-1)", gaps: true }];

function ZoomDemo() {
    const [sel, setSel] = useState<number | null>(null);
    const [zoom, setZoom] = useState<[number, number] | null>([195, 228]);
    const select = useCallback((i: number | null) => setSel(i), []);
    const onZoom = useCallback((z: [number, number] | null) => setZoom(z), []);
    return (
        <Card>
            <TimeChart points={HR_DAY} span={1} series={HR_SERIES} selected={sel} onSelect={select} label="Heart rate, a day"
                activities={HR_ACTIVITIES} zoom={zoom} onZoom={onZoom} pointLabel={slotTime}
                ticks={[0, 72, 144, 216].map(i => ({ t: i, label: slotTime(i) }))} />
            <ZoomStrip points={HR_DAY} valueKey="v" view={zoom ?? [0, 287]} onView={setZoom} labelOf={slotTime} activities={HR_ACTIVITIES} step={3} min={6} />
        </Card>
    );
}

interface DemoFood { name: string; brand?: string; icon?: string; amount: string; n: NutrientsData }
const FOODS: DemoFood[] = [
    { name: "Tijger brun", brand: "Albert Heijn", amount: "4 serving (140 g)", n: { kcal: 342, proteinG: 11, fatG: 2, carbsG: 67 } },
    { name: "Leerdammer lightlife", brand: "Leerdammer", amount: "2 serving (40 g)", n: { kcal: 105, proteinG: 12, fatG: 6, carbsG: 0 } },
    { name: "ontvette ham", brand: "Everyday", amount: "75 g", n: { kcal: 81, proteinG: 14, fatG: 2, carbsG: 1 } },
    { name: "Boni bio ketchup", brand: "Boni", amount: "50 g", n: { kcal: 49, proteinG: 1, fatG: 0, carbsG: 11 } },
    { name: "Grilled chicken wrap with roasted vegetables and a very long sauce name", brand: "Everyday", amount: "1 wrap (230 g)", n: { kcal: 520, proteinG: 36, fatG: 18, carbsG: 54 } },
];

/** The log list's rows, as the logbook sidebar draws them. */
const LOG_MONTHS: { label: string; count: number; logs: { name: string; meta: string; type: TrainingKind; active?: boolean }[] }[] = [
    { label: "December", count: 1, logs: [{ name: "First day back ouleh", meta: "6d ago · 4 ex · 9 sets", type: "strength", active: true }] },
    { label: "November", count: 3, logs: [
        { name: "Legs", meta: "18 Nov · 5 ex · 15 sets", type: "strength" },
        { name: "Pull", meta: "6 Nov · 4 ex · 12 sets", type: "strength" },
        { name: "Walk", meta: "11 Sep · 1 ex · 1 set", type: "cardio" },
    ] },
];

const TYPES = [{ value: "strength", label: "Strength", count: 31 }, { value: "cardio", label: "Cardio", count: 6 }, { value: "plyo", label: "Plyometric", count: 2 }] as const;
const MUSCLES = ["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Quads", "Hamstrings", "Glutes"].map(m => ({ value: m, label: m }));

const VARIANTS = ["primary", "secondary", "ghost", "danger", "danger-ghost", "link"] as const;

interface Lift { id: string; name: string; muscle: string; equipment: string; best: number; sets: number; last: string | null }
const LIFTS: Lift[] = [
    { id: "1", name: "Bench Press", equipment: "Barbell", muscle: "Chest", best: 82.5, sets: 46, last: "6 Nov" },
    { id: "2", name: "Squat", equipment: "Barbell", muscle: "Quads", best: 110, sets: 38, last: "21 Oct" },
    { id: "3", name: "Barbell Row", equipment: "Barbell", muscle: "Back", best: 70, sets: 41, last: "6 Nov" },
    { id: "4", name: "Dumbbell Romanian Deadlift, Paused, Tempo 3-1-1", equipment: "Dumbbells", muscle: "Hamstrings", best: 32, sets: 12, last: "15 Oct" },
    { id: "5", name: "Incline Dumbbell Press", equipment: "Dumbbells", muscle: "Chest", best: 30, sets: 22, last: null },
    { id: "7", name: "Leg Press", equipment: "Machine", muscle: "Quads", best: 180, sets: 30, last: "21 Oct" },
    { id: "8", name: "Overhead Press", equipment: "Barbell", muscle: "Shoulders", best: 50, sets: 33, last: "2 Nov" },
    { id: "6", name: "Lat Pulldown", equipment: "Cable", muscle: "Back", best: 65, sets: 27, last: "6 Nov" },
];

function ButtonsDemo() {
    return (
        <Demo name="Button" note="primary (one per screen), secondary, ghost, danger, danger-ghost, link; md and sm; icon, icon-only (tooltip), disabled">
            <Card>
                <div className="gallery-stack">
                    {VARIANTS.map(v => (
                        <div key={v} className="gallery-row">
                            <code className="gallery-code">{v}</code>
                            <Button variant={v}>Save</Button>
                            <Button variant={v} icon={<Plus aria-hidden />}>New goal</Button>
                            <Button variant={v} iconEnd={<ChevronDown aria-hidden />}>Options</Button>
                            {v !== "link" && <Button variant={v} iconOnly label="Edit" icon={<Pencil aria-hidden />} />}
                            {v !== "link" && <Button variant={v} iconOnly label="Settings" icon={<Settings2 aria-hidden />} />}
                            <Button variant={v} disabled>Disabled</Button>
                        </div>
                    ))}
                    <div className="gallery-row">
                        <code className="gallery-code">size sm</code>
                        {VARIANTS.filter(v => v !== "link").map(v => <Button key={v} variant={v} size="sm" icon={<Upload aria-hidden />}>Import</Button>)}
                        {VARIANTS.filter(v => v !== "link").map(v => <Button key={`${v}-i`} variant={v} size="sm" iconOnly label="Settings" icon={<Settings2 aria-hidden />} />)}
                    </div>
                    <div className="gallery-row"><code className="gallery-code">block</code><div style={{ flex: 1 }}><Button variant="primary" block>Start workout</Button></div></div>
                </div>
            </Card>
        </Demo>
    );
}

function OverlaysDemo() {
    return (
        <Demo name="Tooltip / InfoHint / Menu" note="tooltip: hover or keyboard focus, a few words; InfoHint: a tap opens an explanation; Menu: actions, no heading">
            <Card>
                <div className="gallery-row">
                    <Tooltip text="Export as CSV"><button type="button" className="gallery-btn">Hover me</button></Tooltip>
                    <span>Est. 1RM <InfoHint title="Estimated one-rep max">Your best set, run through the Epley formula: weight × (1 + reps / 30).</InfoHint></span>
                    <Menu actions={[{ label: "Edit", icon: <Pencil size={16} />, onSelect: () => {} }, { label: "Export", icon: <Download size={16} />, onSelect: () => {} }, { label: "Delete", icon: <Trash2 size={16} />, onSelect: () => {}, danger: true }]} />
                </div>
            </Card>
        </Demo>
    );
}

const LIFT_COLUMNS: Columns<Lift> = [
    { accessorKey: "name", header: "Exercise", meta: { primary: true, sub: r => r.equipment } },
    { accessorKey: "muscle", header: "Muscle", meta: { hideBelow: "md" } },
    { accessorKey: "best", header: "Best", cell: ({ row }) => <Num value={row.original.best} unit="kg" />, meta: { align: "end" } },
    { accessorKey: "sets", header: "Sets", meta: { align: "end", hideBelow: "sm" } },
    { accessorKey: "last", header: "Last done", meta: { hideBelow: "md" } },
];

function TableDemo() {
    const [loading, setLoading] = useState(false);
    return (
        <Demo name="DataTable" note="TanStack Table in shadcn's data-table layout: search, faceted filters with counts, Columns menu; sort by any header; checkboxes and row menus on hover; bulk bar; pager with rows per page">
            <Card>
                <DataTable label="Lifts" noun="exercises" data={LIFTS} columns={LIFT_COLUMNS} getRowId={r => r.id}
                    search="Search exercises" facets={[{ column: "muscle", label: "Muscle" }]} columnPicker
                    initialSort={[{ id: "best", desc: true }]} pageSize={5} loading={loading}
                    toolbarEnd={<Button variant="ghost" onClick={() => { setLoading(true); setTimeout(() => setLoading(false), 1500); }}>Reload</Button>}
                    bulkActions={(rows, clear) => <>
                        <Button size="sm" variant="ghost" icon={<Download aria-hidden />} onClick={clear}>Export</Button>
                        <Button size="sm" variant="danger-ghost" icon={<Trash2 aria-hidden />} onClick={clear}>Delete {rows.length}</Button>
                    </>}
                    rowActions={r => <Menu label={`Actions for ${r.name}`} actions={[{ label: "Edit", icon: <Pencil size={16} />, onSelect: () => {} }, { label: "Delete", icon: <Trash2 size={16} />, onSelect: () => {}, danger: true }]} />}
                />
            </Card>
            <Card>
                <DataTable label="Empty" data={[] as Lift[]} columns={LIFT_COLUMNS} getRowId={r => r.id}
                    empty={<EmptyState variant="block" icon={<Dumbbell size={20} />} action={<Button variant="primary" icon={<Plus aria-hidden />}>New exercise</Button>}>No exercises yet</EmptyState>} />
            </Card>
            <div className="gallery-row">
                <Checkbox label="Not everything is logged" defaultChecked />
                <Checkbox label="Include warm-ups" />
                <Checkbox label="Disabled" disabled />
            </div>
        </Demo>
    );
}

function FormsDemo() {
    const [on, setOn] = useState(true);
    const [off, setOff] = useState(false);
    const [unit, setUnit] = useState("kg");
    const [galleryDate, setGalleryDate] = useState("");
    const [lift, setLift] = useState("");
    const [q, setQ] = useState("");
    const [types, setTypes] = useState<string[]>(["strength"]);
    const [muscles, setMuscles] = useState<string[]>([]);
    const [sort, setSort] = useState<string[]>(["new"]);
    return (
        <>
            <Demo name="Field / Input / Select" note="label above, unit inside the box, hint or error below; native select with Bloom's box">
                <Card>
                    <FieldGrid>
                        <Field label="First name"><Input defaultValue="Frans" /></Field>
                        <Field label="Body weight" info="Used for relative strength and calorie estimates."><Input inputMode="decimal" defaultValue="80" suffix="kg" /></Field>
                        <Field label="Goal type"><Select value={unit} onChange={setUnit} options={[{ value: "kg", label: "Lift a weight" }, { value: "reps", label: "Do more reps" }, { value: "time", label: "Run a distance faster" }]} /></Field>
                        <Field label="Target date" hint="Optional"><DatePicker value={galleryDate} onChange={setGalleryDate} /></Field>
                        <Field label="Email" error="That isn't an email address"><Input defaultValue="frans@" /></Field>
                        <Field label="Disabled"><Input disabled defaultValue="Can't touch this" /></Field>
                        <Field label="Exercise (Combobox: a long list, type to search)" wide>
                            <Combobox value={lift} onChange={setLift} placeholder="Pick an exercise" options={[
                                { value: "bench", label: "Bench Press", group: "You log these" }, { value: "row", label: "Barbell Row", group: "You log these" },
                                { value: "squat", label: "Back Squat", group: "Other exercises" }, { value: "dead", label: "Deadlift", group: "Other exercises" },
                                { value: "ohp", label: "Overhead Press", group: "Other exercises" },
                            ]} />
                        </Field>
                    </FieldGrid>
                </Card>
            </Demo>

            <Demo name="SettingRow / Switch" note="label left, control right, space between rows (no lines); a one-line hint at most, (i) for more">
                <Card>
                    <SettingRow label="Until (DateButton: a date in a row)" control={id => <DateButton label="Until" labelledBy={id} value={galleryDate} empty="Still going" onChange={setGalleryDate} />} />
                    <SettingRow label="Cardio & routes" hint="Route maps and the Cardio tab" checked={on} onChange={setOn} />
                    <SettingRow label="Leaderboard" checked={off} onChange={setOff} />
                    <SettingRow label="Weight unit" info="Changes how weights show everywhere. Stored values stay in kg."
                        control={id => <Select aria-labelledby={id} size="sm" value={unit} onChange={setUnit} options={[{ value: "kg", label: "Kilograms" }, { value: "lb", label: "Pounds" }]} />} />
                        <Select size="sm" quiet compact aria-label="Compact, for a table cell" value={unit} onChange={setUnit} options={[{ value: "kg", label: "kg" }, { value: "lb", label: "lb" }]} />
                    <SettingRow label="Delete account" control={<button type="button" className="gallery-btn">Delete</button>} />
                </Card>
                <div className="gallery-row"><Switch checked={on} onChange={setOn} label="Alone" /><Switch checked={false} onChange={() => {}} label="Off" disabled /></div>
            </Demo>

            <Demo name="Toolbar / SearchField / FilterMenu / FiltersMenu / Menu" note="filters above a list: search grows, menus say what is picked">
                <Card>
                    <Toolbar label="Filter logs" end={<Menu actions={[{ label: "Export", icon: <Download size={16} />, onSelect: () => {} }, { label: "Duplicate", icon: <Copy size={16} />, onSelect: () => {} }, { label: "Delete", icon: <Trash2 size={16} />, onSelect: () => {}, danger: true }]} />}>
                        <SearchField value={q} onChange={setQ} placeholder="Search logs" />
                        <FilterMenu label="Type" options={TYPES} selected={types} onChange={setTypes} />
                        <FilterMenu label="Muscles" options={MUSCLES} selected={muscles} onChange={setMuscles} />
                        <FiltersMenu iconOnly groups={[{ label: "Type", options: TYPES, selected: types, onChange: v => setTypes(v as typeof types) }, { label: "Muscles", options: MUSCLES, selected: muscles, onChange: v => setMuscles(v as typeof muscles) }]} />
                        <Button icon={<Plus aria-hidden />}>New</Button>
                        <FilterMenu label="Sort" single options={[{ value: "new", label: "Newest first" }, { value: "old", label: "Oldest first" }, { value: "vol", label: "Most volume" }]} selected={sort} onChange={setSort} />
                        <FilterMenu label="Sort" single trigger={{ content: "Own trigger", className: "ui-btn soft" }}
                            options={[{ value: "new", label: "Newest first" }, { value: "old", label: "Oldest first" }]} selected={sort} onChange={setSort} />
                    </Toolbar>
                </Card>
            </Demo>

            <Demo name="Badge" note="counts and statuses">
                <div className="gallery-row"><Badge>3</Badge><Badge tone="accent">New</Badge><Badge tone="danger">Undone</Badge><Badge tone="warn">Draft</Badge><Badge icon={<Dumbbell size={11} />}>Custom</Badge></div>
            </Demo>

            <Demo name="KindIcon" note="what kind of training a row is; the sport picks the cardio icon">
                <div className="gallery-row">
                    <KindIcon kind="strength" /><KindIcon kind="mix" />
                    <KindIcon kind="plyometric" />
                    {["Snowboarding", "Swimming", "Tennis", "Yoga", "Something else"].map(name => <KindIcon key={name} kind="cardio" exercise={{ name, discipline: null }} />)}
                </div>
            </Demo>

            <Demo name="EmptyState" note="inline: one quiet line in a card; block: an empty page or list; ghost: faint rows or a chart, for nothing here yet">
                <Card>
                    <EmptyState icon={<Dumbbell size={16} />}>No strength sets this week</EmptyState>
                </Card>
                <Card>
                    <EmptyState variant="block" icon={<Dumbbell size={20} />} action={<button type="button" className="gallery-btn">Log a workout</button>}>No workouts in December yet</EmptyState>
                </Card>
                <Card>
                    <EmptyState ghost="rows" action={<Button variant="primary" icon={<Plus aria-hidden />}>Log workout</Button>}>No workouts yet</EmptyState>
                </Card>
                <Card>
                    <EmptyState ghost="chart">No gear yet</EmptyState>
                </Card>
            </Demo>

            <Demo name="InsightNote / InsightReach / InsightStack" note="every page's notes: a finding, dismissed, nothing found, days still needed. InsightStack holds the block's last height while loading">
                <InsightNotesDemo />
            </Demo>
        </>
    );
}

function ReorderDemo() {
    const [order, setOrder] = useState(["Calories", "Training days", "Sleep"]);
    return (
        <Demo name="ReorderList" note="put a short list in order: drag the grip, or arrow keys on it; optional remove">
            <div style={{ maxWidth: "20rem" }}>
                <ReorderList label="Rings, in order" min={1} items={order.map(o => ({ key: o, label: o }))}
                    onReorder={setOrder} onRemove={k => setOrder(order.filter(o => o !== k))} />
            </div>
        </Demo>
    );
}

function UiGalleryPage() {
    const { dark, toggle } = useDarkModeContext();
    const [range, setRange] = useState("1m");
    const [chip, setChip] = useState("Chest");
    const [sleepOff, setSleepOff] = useState(false);

    return (
        <div className="gallery">
            <PageHeader title="UI gallery" subtitle="Every shared component in its states (dev builds only)" back={{ to: "/dashboard", label: "Dashboard" }}
                actions={<button type="button" className="gallery-btn" onClick={toggle}>{dark ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}{dark ? "Light" : "Dark"}</button>} />
            <div className="page-body sections">
                <ButtonsDemo />
                <FormsDemo />
                <OverlaysDemo />
                <TableDemo />

                <Demo name="PageHeader" note="back button on the left of the title; the page header above is one">
                    <PageHeader title="Hiking" subtitle="Sat 12 Dec, 19.72 km" back={{ to: "/logbook", label: "Logbook" }} actions={<button type="button" className="gallery-btn">Edit</button>} />
                </Demo>

                <Demo name="PeriodSwitcher" note="weeks, months or years, in the page header">
                    <PeriodSwitcher unit="month" value="December 2026" onPrevious={() => undefined} onNext={() => undefined} nextDisabled />
                    <PeriodSwitcher unit="week" value="2026 W51" onPrevious={() => undefined} onNext={() => undefined} jump={{ date: "2026-12-14", onPick: () => undefined }} />
                </Demo>
                <Demo name="LoadFailed" note="data that didn't load: one line and a way to try again">
                    <LoadFailed onRetry={() => undefined}>Couldn't load the leaderboard.</LoadFailed>
                </Demo>
                <Demo name="SectionHeader" note="title, faint hairline, optional more link">
                    <SectionHeader title="Training" more={{ to: "/logbook", label: "Logbook" }} />
                    <SectionHeader title="Body" />
                    <SectionHeader title="A section title that is far too long to fit on one line of a narrow phone screen at all" more={{ to: "/insights", label: "All insights" }} />
                </Demo>

                <Demo name="Card + CardHeader" note="no hairline; the action sits at the card inset on the title line">
                    <div className="gallery-cols">
                        <Card><CardHeader title="Goals" subtitle="What you are working toward" action={<MoreLink to="/insights">All goals</MoreLink>} /><p className="gallery-p">Content goes here.</p></Card>
                        <Card><CardHeader title="No action" subtitle="Just a title and subtitle" /><p className="gallery-p">Content goes here.</p></Card>
                        <Card><CardHeader title={LONG} subtitle={LONG} action={<Button variant="danger-ghost" iconOnly icon={<Trash2 size={14} aria-hidden />} label="Delete" />} /></Card>
                        <Card as="button" type="button"><CardHeader title="Interactive card" subtitle="A button: lifts on hover" /></Card>
                    </div>
                </Demo>

                <Demo name="MetricTile / TileGrid" note="filled, empty, word value, compact, loading (same height as filled); 2 across on phones">
                    <TileGrid>
                        <MetricTile title="Workouts" period="Last 8 weeks" to="/insights/workouts" chart={<MiniBars values={WEEKS} lastIsToday color="var(--chart-1)" />} value="3" unit="this month" />
                        <MetricTile title="Weight trend" period="Last 30 days" to="/insights/weight" chart={<Sparkline values={WEIGHT} />} value="81.2" unit="kg" />
                        <MetricTile title="Muscle focus" period="Last 7 days" to="/insights/muscles" chart={<Sparkline values={WEIGHT} />} value="Arms" />
                        <MetricTile title="Sleep" period="Last 7 nights" to="/insights/sleep" empty="No sleep logged yet" />
                        <MetricTile title="Sleep stages" period="Last 7 nights" to="/insights/sleep" value="7h 12" unit="last night"
                            chart={<MiniBars values={[430, 465, null, 402, 488, 455, 432]} target={480} color="var(--chart-1)"
                                parts={[{ color: "var(--chart-sleep-deep)", values: [70, 82, null, 60, 90, 75, 66] }, { color: "var(--chart-sleep-light)", values: [250, 270, null, 240, 280, 260, 250] }, { color: "var(--chart-sleep-rem)", values: [110, 113, null, 102, 118, 120, null] }]} />} />
                        <SkeletonTile title="Loading tile" period="Last 8 weeks" />
                        <MetricTile title={LONG} period="Last 30 days" to="/insights" chart={<Sparkline values={WEIGHT} />} value="1 234 567" unit="kg lifted" />
                        <MetricTile compact title="Protein" period="Today" to="/food" chart={<TargetBar value={90} target={140} color="var(--macro-protein)" />} value="90" unit="/ 140 g" />
                        <SkeletonTile compact title="Calories" period="Today" />
                    </TileGrid>
                </Demo>

                <Demo name="StatGrid" note="tinted cells fill the row; groups with shares get a proportion bar">
                    <Card>
                        <CardHeader title="This session" subtitle="Pull, Thu 10 Dec" />
                        <StatGrid stats={[{ label: "Duration", value: "1:12", unit: "h" }, { label: "Volume", value: "5.2", unit: "t" }, { label: "Sets", value: "21" }, { label: "Avg RIR", value: "2.1" }, { label: "Records", value: "2" }]} />
                    </Card>
                    <Card>
                        <CardHeader title="Sleep" subtitle="Last 14 nights" />
                        <StatGrid groups={[
                            { label: "Duration", stats: [{ label: "Average", value: "7:12", unit: "h" }, { label: "Highest", value: "8:40", unit: "h" }, { label: "Lowest", value: "5:05", unit: "h" }, { label: "Nights of 7h+", value: "9" }] },
                            { label: "Stages", stats: [{ label: "Deep", value: "18", unit: "%", share: 18, color: "var(--chart-1)" }, { label: "REM", value: "22", unit: "%", share: 22, color: "var(--chart-2)" }, { label: "Light", value: "52", unit: "%", share: 52, color: "var(--macro-carbs)" }, { label: "Awake", value: "8", unit: "%", share: 8, color: "var(--macro-fat)" }] },
                            { label: "Consistency", stats: [{ label: "Bedtime", value: "23:20" }, { label: "Wake", value: "06:35" }, { label: "Spread", value: "± 24", unit: "min" }] },
                        ]} />
                    </Card>
                </Demo>

                <Demo name="Legend" note="one row, wraps; description in an (i); dashed swatch for targets">
                    <Card>
                        <Legend items={[
                            { label: "Deep", color: "var(--chart-1)", hint: "The slowest sleep, when the body repairs itself." },
                            { label: "REM", color: "var(--chart-2)" },
                            { label: "Light", color: "var(--macro-carbs)" },
                            { label: "Awake", color: "var(--macro-fat)" },
                            { label: "Target 8 h", color: "var(--chart-target)", kind: "dashed" as const },
                        ]} />
                    </Card>
                </Demo>

                <Demo name="ChartReadout" note="the metric page headline; the real TimeChart in the metric page's card: hover it and the number swaps in place">
                    <div className="gallery-cols gallery-cols-wide">
                        <ChartCardDemo kind="weight" />
                        <ChartCardDemo kind="macros" />
                    </div>
                </Demo>

                <Demo name="ActivityRow · ZoomStrip" note="a day's sleep and sessions above the chart (each icon opens it); the strip under a zoomed chart: grips, drag the window, tap a mark to zoom to it">
                    <ZoomDemo />
                </Demo>

                <Demo name="Skeleton" note="shown after ~200 ms; no shimmer under reduced motion">
                    <div className="gallery-cols">
                        <Card><Skeleton width="40%" height="1rem" /><SkeletonText lines={3} /></Card>
                        <Card><SkeletonChart height="8rem" /></Card>
                        <Card><button type="button" className="gallery-btn" onClick={() => setSleepOff(o => !o)}>{sleepOff ? "Show text" : "Show skeleton"}</button>{sleepOff ? <SkeletonText lines={2} /> : <p className="gallery-p">Real text, same place.</p>}</Card>
                    </div>
                </Demo>

                <Demo name="Sheet / SheetActions" note="bottom sheet at ≤768, anchored popover above; one wide button at its foot, no Cancel">
                    <Card><SheetDemo /></Card>
                </Demo>

                <Demo name="ListCard: food" note="the food log's cards (and the add-food list): each food its own card, no hairlines">
                    <ListCard label="Foods">
                        {FOODS.map(f => (
                            <ListCardItem key={f.name} onClick={() => undefined}
                                leading={<span className="food-entry-icon"><FoodIcon name={f.name} icon={f.icon} size={24} /></span>}
                                trailing={<span className="food-entry-kcal"><b>{f.n.kcal}</b><KcalMark /></span>}>
                                <span className="food-entry-name"><FoodName name={f.name} brand={f.brand} /></span>
                                <span className="food-entry-meta"><MacroLine n={f.n} /><span className="food-entry-amount">· {f.amount}</span></span>
                            </ListCardItem>
                        ))}
                    </ListCard>
                </Demo>

                <Demo name="Log list" note="the logbook sidebar's month groups and rows (today's markup, the target for ListCard)">
                    <div className="gallery-sidebar">
                        {LOG_MONTHS.map(m => (
                            <section key={m.label} className="sidebar-month" aria-label={m.label}>
                                <h3 className="sidebar-month-header"><span className="sidebar-month-label">{m.label}</span><span className="sidebar-month-count">{m.count} workout{m.count !== 1 ? "s" : ""}</span></h3>
                                {m.logs.map(l => (
                                    <div key={l.name} className={`sidebar-card${l.active ? " active" : ""}`}>
                                        <KindIcon kind={l.type} />
                                        <p className="sidebar-card-name">{l.name}</p>
                                        <span className="sidebar-card-meta">{l.meta}</span>
                                    </div>
                                ))}
                            </section>
                        ))}
                    </div>
                </Demo>

                <ReorderDemo />
                <Demo name="Chip / Segmented" note="one look for filters and range pickers">
                    <div className="gallery-row">
                        {["Chest", "Back", "Legs", "Recently used"].map(c => <Chip key={c} selected={chip === c} onClick={() => setChip(c)}>{c}</Chip>)}
                        <Chip>Label only</Chip>
                        <Chip tone="danger">No match: bnech</Chip>
                    </div>
                    <div className="gallery-row">
                        <AddChip detail="690 g · +76 g protein" onClick={() => {}}>Skyr</AddChip>
                        <AddChip detail="80 g · +13 g fat" onClick={() => {}}>Leerdammer lightlife</AddChip>
                    </div>
                    <div className="gallery-row">
                        <Segmented label="Range" size="sm" value={range} onChange={setRange} options={[{ value: "1w", label: "1W" }, { value: "1m", label: "1M" }, { value: "3m", label: "3M" }, { value: "all", label: "All" }]} />
                        <Segmented label="Views" tabs value={range} onChange={setRange} options={[{ value: "1w", label: "Search", icon: <Search size={16} aria-hidden /> }, { value: "1m", label: "Library", icon: <BookOpen size={16} aria-hidden /> }]} />
                        <Segmented label="Suggested" size="sm" value={range} onChange={setRange} options={[{ value: "1w", label: "1W" }, { value: "1m", label: "1M", suggested: true }, { value: "3m", label: "3M" }]} />
                    </div>
                </Demo>

                <Demo name="MoreLink / InlineArrow / Change" note="icons instead of text arrows">
                    <div className="gallery-row">
                        <MoreLink to="/logbook">Logbook</MoreLink>
                        <span>80<InlineArrow />85 kg</span>
                        <Change percent={4} />
                        <Change percent={-2} />
                        <Change percent={0} />
                    </div>
                </Demo>
            </div>
        </div>
    );
}

export default UiGalleryPage;
