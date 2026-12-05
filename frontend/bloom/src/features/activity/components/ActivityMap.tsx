import { useEffect, useMemo } from "react";
import { MapContainer, TileLayer, Polyline, CircleMarker, useMap } from "react-leaflet";
import type { LatLngTuple, LeafletMouseEvent } from "leaflet";
import "leaflet/dist/leaflet.css";
import { TILE_URL, TILE_ATTRIBUTION, tileClassName } from "../../../utils/mapTiles.ts";
import { useDarkModeContext } from "../../../context/DarkModeContext.tsx";
import { nearestPointIndex, type Streams } from "../activityData.ts";

interface Props {
    streams: Streams;
    cursor: number | null;
    onCursor: (index: number | null) => void;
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

/**
 * The route on a map. Extension point for #49 (metric colouring): replace the single `Polyline` by
 * segments coloured from a stream; the cursor marker stays as is.
 */
function ActivityMap({ streams, cursor, onCursor }: Props) {
    const { dark } = useDarkModeContext();
    const positions = useMemo<LatLngTuple[]>(() => streams.lat.map((la, i) => [la, streams.lon[i]]), [streams]);
    const at = cursor != null ? positions[cursor] : null;

    return (
        <div className="activity-route-map" data-testid="activity-map">
            <MapContainer center={positions[0]} zoom={13} scrollWheelZoom={false} style={{ width: "100%", height: "100%" }}>
                <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} className={tileClassName(dark)} />
                <Polyline positions={positions} className="activity-map-route" pathOptions={{ weight: 4, opacity: 0.9 }} />
                <CircleMarker center={positions[0]} radius={6} className="activity-map-start" />
                <CircleMarker center={positions[positions.length - 1]} radius={6} className="activity-map-end" />
                {at && <CircleMarker center={at} radius={8} className="activity-map-cursor" />}
                <FitBounds positions={positions} />
                <MapCursor streams={streams} onCursor={onCursor} />
            </MapContainer>
        </div>
    );
}

export default ActivityMap;
