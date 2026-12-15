import { effortDetail, effortRange, effortStart, effortValue, type BestEffort } from "../bestEfforts.ts";
import Button from "../../../components/ui/Button.tsx";
import { sameRange, type Range } from "../rangeStats.ts";
import PrBadge from "../../../components/general/PrBadge.tsx";
import "../../../assets/css/best-efforts.css";

interface Props {
    efforts: BestEffort[];
    /** The stretch currently selected on the charts and map (#50). */
    selected: Range | null;
    /** Called with an effort's stretch, or null to clear when it is already the selection. */
    onSelect: (range: Range | null) => void;
}

/**
 * The fastest stretches inside this activity: best 1 km, 5 km ... for a run, best 5/20/60 minutes for a ride.
 * "Show" selects the stretch on the charts and map, like dragging over it. A PR badge marks an effort that beat all earlier ones.
 */
function ActivityBestEfforts({ efforts, selected, onSelect }: Props) {
    const power = efforts.some(e => e.kind === "Power");
    const timed = efforts.some(e => e.kind !== "Distance");
    return (
        <div className="best-efforts-scroll" data-testid="best-efforts">
            <table className="best-efforts">
                <thead>
                    <tr>
                        <th scope="col">Effort</th>
                        <th scope="col">{timed ? (power ? "Power" : "Speed") : "Time"}</th>
                        <th scope="col">{timed ? (power ? "Speed" : "Distance") : "Pace"}</th>
                        <th scope="col">Starts at</th>
                        <th scope="col"><span className="sr-only">Show on the charts</span></th>
                    </tr>
                </thead>
                <tbody>
                    {efforts.map(e => {
                        const range = effortRange(e);
                        const active = sameRange(selected, range);
                        return (
                            <tr key={e.key} className={active ? "is-selected" : undefined} data-testid={`best-effort-${e.key}`}>
                                <th scope="row">
                                    {e.label}
                                    {e.isPr && <PrBadge />}
                                </th>
                                <td className="best-effort-value">{effortValue(e)}</td>
                                <td>{effortDetail(e)}</td>
                                <td>{effortStart(e)}</td>
                                <td>
                                    <Button size="sm" variant={active ? "primary" : "soft"} aria-pressed={active}
                                        aria-label={`Show ${e.label} on the charts`}
                                        onClick={() => onSelect(active ? null : range)}>
                                        Show
                                    </Button>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

export default ActivityBestEfforts;
