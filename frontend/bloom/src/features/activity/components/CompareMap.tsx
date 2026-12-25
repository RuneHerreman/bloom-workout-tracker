import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Polyline, useMap, ZoomControl } from "react-leaflet";
import type { LatLngTuple, LeafletMouseEvent } from "leaflet";
import "leaflet/dist/leaflet.css";
import BaseMap from "../../../components/map/BaseMap.tsx";
import { nearestPointIndex, type Streams } from "../activityData.ts";
import { positionAt } from "../compare.ts";

interface Props {
    current: Streams;
    other: Streams;
    /** An index into the current activity's streams. */
    cursor: number | null;
    onCursor: (index: number | null) => void;
}

function Follow({ positions, current, onCursor }: { positions: LatLngTuple[] } & Pick<Props, "current" | "onCursor">) {
    const map = useMap();
    useEffect(() => {
        if (positions.length > 1) map.fitBounds(positions, { padding: [24, 24] });
    }, [map, positions]);
    useEffect(() => {
        const at = (e: LeafletMouseEvent) => onCursor(nearestPointIndex(current.lat, current.lon, e.latlng.lat, e.latlng.lng));
        const leave = () => onCursor(null);
        map.on("mousemove", at);
        map.on("click", at);
        map.on("mouseout", leave);
        return () => { map.off("mousemove", at); map.off("click", at); map.off("mouseout", leave); };
    }, [map, current, onCursor]);
    return null;
}

/** Both tracks on one map. Each marker is where that activity was at the same time after its start. */
function CompareMap({ current, other, cursor, onCursor }: Props) {
    const mine = useMemo<LatLngTuple[]>(() => current.lat.map((la, i) => [la, current.lon[i]]), [current]);
    const theirs = useMemo<LatLngTuple[]>(() => other.lat.map((la, i) => [la, other.lon[i]]), [other]);
    const all = useMemo(() => [...mine, ...theirs], [mine, theirs]);
    const at = cursor != null ? mine[cursor] : null;
    // Without both clocks there is no "same moment": the other marker is left out.
    const ghost = cursor != null && current.timeS && other.timeS ? positionAt(other, current.timeS[cursor]) : null;

    return (
        <div className="activity-route-map" data-testid="compare-map">
            <MapContainer center={mine[0]} zoom={13} zoomControl={false} scrollWheelZoom={false} style={{ width: "100%", height: "100%" }}>
                <BaseMap />
                <ZoomControl position="bottomright" />
                <Polyline positions={mine} className="activity-map-route" pathOptions={{ weight: 5, opacity: 0.9 }} interactive={false} />
                {/* On top and thinner: on a shared road both stay visible. */}
                <Polyline positions={theirs} className="activity-map-other" pathOptions={{ weight: 2, opacity: 1, dashArray: "6 8" }} interactive={false} />
                {ghost && <CircleMarker center={[ghost[0], ghost[1]]} radius={8} className="activity-map-ghost" />}
                {at && <CircleMarker center={at} radius={8} className="activity-map-cursor" />}
                <Follow positions={all} current={current} onCursor={onCursor} />
            </MapContainer>
        </div>
    );
}

export default CompareMap;
