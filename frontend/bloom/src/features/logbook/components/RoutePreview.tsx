import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { MapContainer, Polyline, useMap } from "react-leaflet";
import type { LatLngTuple } from "leaflet";
import "leaflet/dist/leaflet.css";
import { ChevronRight } from "../../../components/icons/index.tsx";
import BaseMap from "../../../components/map/BaseMap.tsx";
import { parseGpxTrackPoints } from "../gpxUtils.ts";
import { decodePolyline } from "../../routes/routeGeometry.ts";
import {t} from "../../../i18n/index.ts";

function FitBounds({ positions }: { positions: LatLngTuple[] }) {
    const map = useMap();
    useEffect(() => {
        if (positions.length > 1) map.fitBounds(positions, { padding: [20, 20] });
    }, [map, positions]);
    return null;
}

interface RoutePreviewProps {
    /** The exercise's GPX/TCX file, once it is in. */
    gpx?: string | null;
    /** The route's stored simplified line (encoded polyline), drawn until the file is in. */
    line?: string;
    /** The route's analysis page, once the saved workout has one. */
    analysisTo?: string;
}

/**
 * An exercise's GPS track as a still map in its card, like the map on a Strava activity: it doesn't pan or zoom here,
 * the Analysis pill opens the full page.
 */
function RoutePreview({ gpx, line, analysisTo }: RoutePreviewProps) {
    const positions = useMemo<LatLngTuple[]>(() => {
        if (gpx) return parseGpxTrackPoints(gpx).map(p => [p.lat, p.lon]);
        const flat = line ? decodePolyline(line) : [];
        return Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i], flat[2 * i + 1]]);
    }, [gpx, line]);
    if (positions.length < 2) return null;

    return (
        <div className="log-route-preview">
            <MapContainer center={positions[0]} zoom={13} dragging={false} zoomControl={false} scrollWheelZoom={false}
                doubleClickZoom={false} touchZoom={false} boxZoom={false} keyboard={false}
                style={{ width: "100%", height: "100%" }}>
                <BaseMap />
                <Polyline positions={positions} className="log-route-line" pathOptions={{ weight: 4, opacity: 0.95 }} interactive={false} />
                <FitBounds positions={positions} />
            </MapContainer>
            {analysisTo && <Link to={analysisTo} className="log-route-open"><span className="ui-label">{t("Analysis")}</span>{" "}<ChevronRight size={16} aria-hidden /></Link>}
        </div>
    );
}

export default RoutePreview;
