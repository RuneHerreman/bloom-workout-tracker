import { useCallback, useRef, useState, type ReactNode } from "react";
import { Moon, Sun, Trash2 } from "lucide-react";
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
import ListCard, { ListCardItem } from "../../components/ui/ListCard.tsx";
import Chip from "../../components/ui/Chip.tsx";
import MoreLink from "../../components/ui/MoreLink.tsx";
import InlineArrow from "../../components/ui/InlineArrow.tsx";
import ChangeArrow from "../../components/ui/ChangeArrow.tsx";
import Segmented from "../../components/general/Segmented.tsx";
import Skeleton, { SkeletonChart, SkeletonText } from "../../components/general/Skeleton.tsx";
import TimeChart, { type ChartPoint, type ChartSeries } from "../../components/charts/TimeChart.tsx";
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

function SheetDemo() {
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLButtonElement>(null);
    return (
        <>
            <button ref={anchor} type="button" className="gallery-btn" onClick={() => setOpen(o => !o)} aria-expanded={open}>Open the sheet</button>
            {open && (
                <Sheet title="Heart rate zones" anchor={anchor} onClose={() => setOpen(false)}>
                    <p>A bottom sheet at 768 px and below, a popover with a caret above that. Escape or a click outside closes it.</p>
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
                ? [{ label: "Trend", color: "var(--chart-1)" }, { label: "Weigh-ins", color: "var(--chart-1)" }, { label: "Goal 80 kg", color: "var(--chart-target)", dashed: true }]
                : [{ label: "Protein", color: "var(--macro-protein)" }, { label: "Fat", color: "var(--macro-fat)" }, { label: "Carbs", color: "var(--macro-carbs)" }]} />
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
const LOG_MONTHS: { label: string; count: number; logs: { name: string; meta: string; type: string; active?: boolean }[] }[] = [
    { label: "December", count: 1, logs: [{ name: "First day back ouleh", meta: "6d ago · 4 ex · 9 sets", type: "strength", active: true }] },
    { label: "November", count: 3, logs: [
        { name: "Legs", meta: "Nov 18, 2026 · 5 ex · 15 sets", type: "strength" },
        { name: "Pull", meta: "Nov 6, 2026 · 4 ex · 12 sets", type: "strength" },
        { name: "Walk", meta: "Sep 11, 2026 · 1 ex · 1 set", type: "cardio" },
    ] },
];

function UiGalleryPage() {
    const { dark, toggle } = useDarkModeContext();
    const [range, setRange] = useState("1m");
    const [chip, setChip] = useState("Chest");
    const [sleepOff, setSleepOff] = useState(false);

    return (
        <div className="gallery">
            <PageHeader title="UI gallery" subtitle="Every shared component in its states (dev builds only)" back={{ to: "/dashboard", label: "Dashboard" }}
                actions={<button type="button" className="gallery-btn" onClick={toggle}>{dark ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}{dark ? "Light" : "Dark"}</button>} />
            <div className="gallery-body">
                <Demo name="PageHeader" note="back button on the left of the title; the page header above is one">
                    <PageHeader title="Hiking" subtitle="Sat 12 Dec, 19.72 km" back={{ to: "/logbook", label: "Logbook" }} actions={<button type="button" className="gallery-btn">Edit</button>} />
                </Demo>

                <Demo name="SectionHeader" note="serif title, faint hairline, optional more link">
                    <SectionHeader title="Training" more={{ to: "/logbook", label: "Logbook" }} />
                    <SectionHeader title="Body" />
                    <SectionHeader title="A section title that is far too long to fit on one line of a narrow phone screen at all" more={{ to: "/insights", label: "All insights" }} />
                </Demo>

                <Demo name="Card + CardHeader" note="no hairline; the action sits at the card inset on the title line">
                    <div className="gallery-cols">
                        <Card><CardHeader title="Goals" subtitle="What you are working toward" action={<MoreLink to="/goals">All goals</MoreLink>} /><p className="gallery-p">Content goes here.</p></Card>
                        <Card><CardHeader title="No action" subtitle="Just a title and subtitle" /><p className="gallery-p">Content goes here.</p></Card>
                        <Card><CardHeader title={LONG} subtitle={LONG} action={<button type="button" className="icon-btn danger" aria-label="Delete"><Trash2 size={14} aria-hidden /></button>} /></Card>
                        <Card as="button" type="button"><CardHeader title="Interactive card" subtitle="A button: lifts on hover" /></Card>
                    </div>
                </Demo>

                <Demo name="MetricTile / TileGrid" note="filled, empty, word value, compact, loading (same height as filled); 2 across on phones">
                    <TileGrid>
                        <MetricTile title="Workouts" period="Last 8 weeks" to="/insights/workouts" chart={<MiniBars values={WEEKS} lastIsToday color="var(--chart-1)" />} value="3" unit="this month" />
                        <MetricTile title="Weight trend" period="Last 30 days" to="/insights/weight" chart={<Sparkline values={WEIGHT} />} value="81.2" unit="kg" />
                        <MetricTile title="Muscle focus" period="Last 7 days" to="/insights/muscles" chart={<Sparkline values={WEIGHT} />} value="Arms" />
                        <MetricTile title="Sleep" period="Last 7 nights" to="/insights/sleep" empty="No sleep logged yet" />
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
                            { label: "Target 8 h", color: "var(--chart-target)", dashed: true },
                        ]} />
                    </Card>
                </Demo>

                <Demo name="ChartReadout" note="the metric page headline; the real TimeChart in the metric page's card: hover it and the number swaps in place">
                    <div className="gallery-cols gallery-cols-wide">
                        <ChartCardDemo kind="weight" />
                        <ChartCardDemo kind="macros" />
                    </div>
                </Demo>

                <Demo name="Skeleton" note="shown after ~200 ms; no shimmer under reduced motion">
                    <div className="gallery-cols">
                        <Card><Skeleton width="40%" height="1rem" /><SkeletonText lines={3} /></Card>
                        <Card><SkeletonChart height="8rem" /></Card>
                        <Card><button type="button" className="gallery-btn" onClick={() => setSleepOff(o => !o)}>{sleepOff ? "Show text" : "Show skeleton"}</button>{sleepOff ? <SkeletonText lines={2} /> : <p className="gallery-p">Real text, same place.</p>}</Card>
                    </div>
                </Demo>

                <Demo name="Sheet" note="bottom sheet at ≤768, anchored popover above">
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
                                    <div key={l.name} className={`sidebar-card ${l.type}${l.active ? " active" : ""}`}>
                                        <span className={`type-dot ${l.type}`} />
                                        <p className="sidebar-card-name">{l.name}</p>
                                        <span className="sidebar-card-meta">{l.meta}</span>
                                    </div>
                                ))}
                            </section>
                        ))}
                    </div>
                </Demo>

                <Demo name="Chip / Segmented" note="one look for filters and range pickers">
                    <div className="gallery-row">
                        {["Chest", "Back", "Legs", "Recently used"].map(c => <Chip key={c} selected={chip === c} onClick={() => setChip(c)}>{c}</Chip>)}
                        <Chip>Label only</Chip>
                        <Chip tone="danger">No match: bnech</Chip>
                    </div>
                    <div className="gallery-row">
                        <Segmented label="Range" size="sm" value={range} onChange={setRange} options={[{ value: "1w", label: "1W" }, { value: "1m", label: "1M" }, { value: "3m", label: "3M" }, { value: "all", label: "All" }]} />
                    </div>
                </Demo>

                <Demo name="MoreLink / InlineArrow / ChangeArrow" note="icons instead of text arrows">
                    <div className="gallery-row">
                        <MoreLink to="/logbook">Logbook</MoreLink>
                        <span>80<InlineArrow />85 kg</span>
                        <span><ChangeArrow change={4} />4%</span>
                        <span><ChangeArrow change={-2} />2%</span>
                        <span><ChangeArrow change={0} />0%</span>
                    </div>
                </Demo>
            </div>
        </div>
    );
}

export default UiGalleryPage;
