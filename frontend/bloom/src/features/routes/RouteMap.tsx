import { useEffect, useRef } from "react";
import { MapContainer, TileLayer, CircleMarker, ZoomControl, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { Map as LeafletMap } from "leaflet";
import { TILE_URL, TILE_ATTRIBUTION, tileClassName } from "../../utils/mapTiles.ts";
import { DensityLayer } from "./DensityLayer.ts";
import type { Bounds, ExplorerRoute, LatLon } from "./routeGeometry.ts";

export interface FitRequest { bounds: Bounds | null; seq: number }

interface Props {
    routes: readonly ExplorerRoute[];
    selectedId: string | null;
    dark: boolean;
    fit: FitRequest;
    marker: LatLon | null;
    onPick: (at: LatLon, toleranceM: number) => void;
    onDrawn: (ms: number) => void;
}

function DensityOverlay({ routes, selectedId, dark, onDrawn }: Pick<Props, "routes" | "selectedId" | "dark" | "onDrawn">) {
    const map = useMap();
    const layer = useRef<DensityLayer | null>(null);
    const drawn = useRef(onDrawn);
    useEffect(() => { drawn.current = onDrawn; });

    useEffect(() => {
        const l = new DensityLayer();
        l.onDrawn = ms => drawn.current(ms);
        l.addTo(map);
        layer.current = l;
        return () => { l.remove(); layer.current = null; };
    }, [map]);

    useEffect(() => { layer.current?.update({ routes, selectedId, dark }); }, [routes, selectedId, dark]);
    return null;
}

function FitController({ fit }: { fit: FitRequest }) {
    const map = useMap();
    useEffect(() => {
        if (!fit.bounds) return;
        const { south, west, north, east } = fit.bounds;
        map.invalidateSize();
        map.fitBounds([[south, west], [north, east]], { padding: [32, 32], animate: false, maxZoom: 15 });
    }, [map, fit]);
    return null;
}

/** A click is a pick of everything within ~12 px (18 px for fingers) of the point. */
function PickHandler({ onPick }: { onPick: Props["onPick"] }) {
    useMapEvents({
        click(e) {
            const map = e.target as LeafletMap;
            const coarse = matchMedia("(pointer: coarse)").matches;
            const px = coarse ? 18 : 12;
            const metresPerPixel = (156543.03392 * Math.cos((e.latlng.lat * Math.PI) / 180)) / 2 ** map.getZoom();
            onPick([e.latlng.lat, e.latlng.lng], px * metresPerPixel);
        },
    });
    return null;
}

export default function RouteMap({ routes, selectedId, dark, fit, marker, onPick, onDrawn }: Props) {
    return (
        <MapContainer
            center={[20, 0]}
            zoom={2}
            zoomAnimation={false}
            markerZoomAnimation={false}
            zoomControl={false}
            style={{ width: "100%", height: "100%" }}
        >
            <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} className={tileClassName(dark)} />
            <DensityOverlay routes={routes} selectedId={selectedId} dark={dark} onDrawn={onDrawn} />
            <ZoomControl position="bottomright" />
            <FitController fit={fit} />
            <PickHandler onPick={onPick} />
            {marker && (
                <CircleMarker
                    center={[marker[0], marker[1]]}
                    radius={7}
                    pathOptions={{ color: dark ? "#ffffff" : "#26221c", weight: 2, fillColor: "#E9762B", fillOpacity: 0.9 }}
                />
            )}
        </MapContainer>
    );
}
