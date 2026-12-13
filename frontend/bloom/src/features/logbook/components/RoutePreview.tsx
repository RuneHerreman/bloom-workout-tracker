import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { MapContainer, TileLayer, Polyline, useMap } from "react-leaflet";
import type { LatLngTuple } from "leaflet";
import "leaflet/dist/leaflet.css";
import { ChevronRight } from "lucide-react";
import { TILE_URL, TILE_ATTRIBUTION, tileClassName } from "../../../utils/mapTiles.ts";
import { useDarkModeContext } from "../../../context/DarkModeContext.tsx";
import { parseGpxTrackPoints } from "../gpxUtils.ts";

function FitBounds({ positions }: { positions: LatLngTuple[] }) {
    const map = useMap();
    useEffect(() => {
        if (positions.length > 1) map.fitBounds(positions, { padding: [20, 20] });
    }, [map, positions]);
    return null;
}

interface RoutePreviewProps {
    /** The exercise's GPX/TCX file. */
    gpx: string;
    /** The route's analysis page, once the saved workout has one. */
    analysisTo?: string;
}

/**
 * An exercise's GPS track as a still map in its card, like the map on a Strava activity: it doesn't pan or zoom here,
 * the Analysis pill opens the full page.
 */
function RoutePreview({ gpx, analysisTo }: RoutePreviewProps) {
    const { dark } = useDarkModeContext();
    const positions = useMemo<LatLngTuple[]>(() => parseGpxTrackPoints(gpx).map(p => [p.lat, p.lon]), [gpx]);
    if (positions.length < 2) return null;

    return (
        <div className="log-route-preview">
            <MapContainer center={positions[0]} zoom={13} dragging={false} zoomControl={false} scrollWheelZoom={false}
                doubleClickZoom={false} touchZoom={false} boxZoom={false} keyboard={false}
                style={{ width: "100%", height: "100%" }}>
                <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} className={tileClassName(dark)} />
                <Polyline positions={positions} className="log-route-line" pathOptions={{ weight: 4, opacity: 0.95 }} interactive={false} />
                <FitBounds positions={positions} />
            </MapContainer>
            {analysisTo && <Link to={analysisTo} className="log-route-open">Analysis <ChevronRight size={16} aria-hidden /></Link>}
        </div>
    );
}

export default RoutePreview;
