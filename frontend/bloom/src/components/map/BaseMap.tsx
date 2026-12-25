import { useEffect } from "react";
import { useMap } from "react-leaflet";
import { maplibreGL } from "@maplibre/maplibre-gl-leaflet";
import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { useDarkModeContext } from "../../context/DarkModeContext.tsx";
import { MAP_ATTRIBUTION, mapStyle } from "../../utils/mapStyle.ts";

// MapLibre looks for its worker next to its own module, where a build puts nothing: have Vite bundle it.
setWorkerUrl(workerUrl);

/** The base map under a Leaflet map (inside `MapContainer`): Bloom's minimal vector style, following the theme. */
function BaseMap() {
    const map = useMap();
    const { dark } = useDarkModeContext();

    useEffect(() => {
        const layer = maplibreGL({ style: mapStyle(), attributionControl: false });
        layer.addTo(map);
        map.attributionControl?.setPrefix(false);
        map.attributionControl?.addAttribution(MAP_ATTRIBUTION);
        return () => {
            map.attributionControl?.removeAttribution(MAP_ATTRIBUTION);
            layer.remove();
        };
    }, [map]);

    // A theme switch restyles the map in place. A frame later: the root's `.dark` is set by the layout's own effect,
    // which runs after this one.
    useEffect(() => {
        const frame = requestAnimationFrame(() => {
            map.eachLayer(l => {
                const gl = (l as { getMaplibreMap?: () => { setStyle: (s: unknown) => void } | null }).getMaplibreMap?.();
                gl?.setStyle(mapStyle());
            });
        });
        return () => cancelAnimationFrame(frame);
    }, [map, dark]);

    return null;
}

export default BaseMap;
