import { useEffect, useMemo, useState } from "react";
import { MapContainer, Polyline, CircleMarker, Tooltip, useMap, ZoomControl } from "react-leaflet";
import type { LatLngTuple, LeafletMouseEvent, Tooltip as LeafletTooltip } from "leaflet";
import "leaflet/dist/leaflet.css";
import BaseMap from "../../../components/map/BaseMap.tsx";
import { useDarkModeContext } from "../../../context/DarkModeContext.tsx";
import { nearestPointIndex, type Streams } from "../activityData.ts";
import {
    availableMetrics, buildSegments, COLOUR_SCALES, defaultMetric, describeValue, metricInfo, metricValues,
    neutralColour, ROUTE_METRICS, valueRange, type MetricInfo, type RouteMetric,
} from "../routeColour.ts";
import type { Range } from "../rangeStats.ts";
import { RouteLegend, RouteMetricPicker } from "./RouteColourControls.tsx";

interface Props {
    streams: Streams;
    cursor: number | null;
    onCursor: (index: number | null) => void;
    /** The selected stretch (#50), drawn as a halo under the route. */
    selection: Range | null;
}

function FitBounds({ positions }: { positions: LatLngTuple[] }) {
    const map = useMap();
    useEffect(() => {
        if (positions.length > 1) map.fitBounds(positions, { padding: [24, 24] });
    }, [map, positions]);
    return null;
}

/** Moving over (or tapping) the map sets the shared cursor to the nearest sample. */
function MapCursor({ streams, onCursor }: Pick<Props, "streams" | "onCursor">) {
    const map = useMap();
    useEffect(() => {
        const at = (e: LeafletMouseEvent) => onCursor(nearestPointIndex(streams.lat, streams.lon, e.latlng.lat, e.latlng.lng));
        const leave = () => onCursor(null);
        map.on("mousemove", at);
        map.on("click", at);
        map.on("mouseout", leave);
        return () => { map.off("mousemove", at); map.off("click", at); map.off("mouseout", leave); };
    }, [map, streams, onCursor]);
    return null;
}

/** The route on a map, optionally coloured by a metric; the cursor marker's tooltip shows the value there. */
function ActivityMap({ streams, cursor, onCursor, selection }: Props) {
    const { dark } = useDarkModeContext();
    const positions = useMemo<LatLngTuple[]>(() => streams.lat.map((la, i) => [la, streams.lon[i]]), [streams]);
    const at = cursor != null ? positions[cursor] : null;

    const available = useMemo(() => availableMetrics(streams), [streams]);
    // null = plain route. `undefined` = not chosen yet, so the best available metric is used.
    const [chosen, setChosen] = useState<RouteMetric | null | undefined>(undefined);
    const metric = chosen === undefined ? defaultMetric(available) : chosen && available.has(chosen) ? chosen : null;

    const infos = useMemo(
        () => Object.fromEntries(ROUTE_METRICS.map(k => [k, metricInfo(k, streams.sport)])) as Record<RouteMetric, MetricInfo>,
        [streams.sport],
    );
    const values = useMemo(() => (metric ? metricValues(streams, metric) : null), [streams, metric]);
    const colouring = useMemo(() => {
        if (!metric || !values) return null;
        const range = valueRange(values, metric);
        const scale = COLOUR_SCALES[metric](range, dark, streams.zones);
        return { range, scale, segments: buildSegments(values, scale, neutralColour(dark)) };
    }, [metric, values, dark, streams.zones]);

    const here = cursor != null && values ? values[cursor] : null;

    return (
        <div className="activity-route">
            <div className="route-colour-bar">
                <RouteMetricPicker infos={infos} available={available} value={metric} onChange={setChosen} />
                {metric && colouring && <RouteLegend info={infos[metric]} range={colouring.range} scale={colouring.scale} />}
            </div>
            <div className="activity-route-map" data-testid="activity-map">
                <MapContainer center={positions[0]} zoom={13} zoomControl={false} scrollWheelZoom={false} style={{ width: "100%", height: "100%" }}>
                    <BaseMap />
                    <ZoomControl position="bottomright" />
                    {selection && (
                        <Polyline
                            positions={positions.slice(selection.start, selection.end + 1)}
                            className="activity-map-selection"
                            pathOptions={{ weight: 12, opacity: 0.55, lineCap: "round", lineJoin: "round" }}
                            interactive={false}
                        />
                    )}
                    {colouring ? (
                        <>
                            <Polyline positions={positions} className="activity-map-casing" pathOptions={{ weight: 7, opacity: 0.7 }} interactive={false} />
                            {colouring.segments.map(seg => (
                                <Polyline
                                    key={`${seg.from}-${seg.to}`}
                                    positions={positions.slice(seg.from, seg.to + 1)}
                                    pathOptions={{ color: seg.colour, weight: 4, opacity: 1, lineCap: "butt", lineJoin: "round" }}
                                    interactive={false}
                                />
                            ))}
                        </>
                    ) : (
                        <Polyline positions={positions} className="activity-map-route" pathOptions={{ weight: 4, opacity: 0.9 }} />
                    )}
                    <CircleMarker center={positions[0]} radius={6} className="activity-map-start" />
                    <CircleMarker center={positions[positions.length - 1]} radius={6} className="activity-map-end" />
                    {at && (
                        <CircleMarker center={at} radius={8} className="activity-map-cursor">
                            {/* `auto`: beside the marker, towards the middle of the map, so its edge never cuts the value. */}
                            {metric && <Tooltip permanent direction="auto" offset={[10, 0]} className="route-tooltip"
                                // The same value is in the charts' cursor readout; a nameless role="tooltip" would only add noise (and fail axe).
                                eventHandlers={{ add: e => (e.target as LeafletTooltip).getElement()?.setAttribute("aria-hidden", "true") }}>
                                {describeValue(infos[metric], here)}
                                {here != null && infos[metric].also && <><br />{infos[metric].also(here)}</>}
                            </Tooltip>}
                        </CircleMarker>
                    )}
                    <FitBounds positions={positions} />
                    <MapCursor streams={streams} onCursor={onCursor} />
                </MapContainer>
            </div>
        </div>
    );
}

export default ActivityMap;
