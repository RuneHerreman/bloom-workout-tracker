import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification, SymbolLayerSpecification } from "maplibre-gl";

// The base map under every route: OpenFreeMap's vector tiles (OpenStreetMap data, no key) drawn by MapLibre with
// Bloom's own style, after CARTO's Positron and Dark Matter: close, quiet tones so the route is the only strong colour,
// but enough to know where you are. Roads are pale with a thin edge, and what matters outdoors is drawn too: paths,
// lifts, peaks. Colours come from the --map-* tokens in shared.css, so dark mode is its own style, not an inverted image.

export const MAP_SOURCE = "https://tiles.openfreemap.org/planet";
const MAP_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";

export const MAP_ATTRIBUTION =
    '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> ' +
    '&copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> ' +
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

const MAIN = ["motorway", "trunk", "primary"];
const MEDIUM = ["secondary", "tertiary"];
const SMALL = ["minor", "service"];
const FONT = ["Noto Sans Regular"];

/** A width that grows with the zoom, from `low` px at z10 to `high` px at z18. */
const width = (low: number, high: number) =>
    ["interpolate", ["exponential", 1.6], ["zoom"], 10, low, 18, high] as unknown as number;

const isClass = (names: string[]) => ["in", ["get", "class"], ["literal", names]] as FilterSpecification;
const NAME = ["coalesce", ["get", "name:latin"], ["get", "name"]] as ExpressionSpecification;

/** The style, in the theme the page has now (read from the CSS tokens). */
export function mapStyle(): StyleSpecification {
    const css = getComputedStyle(document.documentElement);
    const token = (name: string) => css.getPropertyValue(`--map-${name}`).trim();

    const area = (id: string, layer: string, color: string, filter?: FilterSpecification, minzoom = 0): LayerSpecification =>
        ({ id, type: "fill", source: "omt", "source-layer": layer, minzoom, ...(filter && { filter }), paint: { "fill-color": token(color) } });
    const line = (id: string, layer: string, color: string, w: number, filter: FilterSpecification, minzoom = 0, dash?: number[]): LayerSpecification =>
        ({
            id, type: "line", source: "omt", "source-layer": layer, minzoom, filter,
            layout: { "line-cap": dash ? "butt" : "round", "line-join": "round" },
            paint: { "line-color": token(color), "line-width": w, ...(dash && { "line-dasharray": dash }) },
        });
    const label = (id: string, layer: string, size: number, minzoom: number, filter?: FilterSpecification, layout?: SymbolLayerSpecification["layout"]): LayerSpecification =>
        ({
            id, type: "symbol", source: "omt", "source-layer": layer, minzoom, ...(filter && { filter }),
            layout: { "text-field": NAME, "text-font": FONT, "text-size": size, "text-max-width": 8, "text-padding": 6, ...layout },
            paint: { "text-color": token("label"), "text-halo-color": token("halo"), "text-halo-width": 1.25 },
        });

    return {
        version: 8,
        glyphs: MAP_GLYPHS,
        sources: { omt: { type: "vector", url: MAP_SOURCE } },
        layers: [
            { id: "land", type: "background", paint: { "background-color": token("land") } },
            area("town", "landuse", "town", isClass(["residential", "commercial", "industrial", "retail"])),
            area("green", "landcover", "green", isClass(["wood", "grass", "farmland"])),
            area("park", "landuse", "park", isClass(["pitch", "track", "playground", "stadium", "cemetery"])),
            area("city-park", "landcover", "park", ["==", ["get", "subclass"], "park"]),
            area("ice", "landcover", "ice", isClass(["ice"])),
            area("water", "water", "water"),
            line("waterway", "waterway", "water", width(0.75, 4), isClass(["river", "canal", "stream"]), 9),
            area("building", "building", "building", undefined, 13),
            line("boundary", "boundary", "line", 1, ["<=", ["get", "admin_level"], 4], 0, [4, 3]),
            line("path", "transportation", "path", width(0.75, 3), isClass(["path", "track"]), 12, [3, 1.5]),
            line("rail", "transportation", "line", width(0.75, 3), isClass(["rail", "transit"]), 10),
            line("lift", "transportation", "line", width(0.75, 2), isClass(["aerialway"]), 10, [6, 2]),
            // Every edge first, then every road: where roads meet they run into each other.
            line("small-edge", "transportation", "edge", width(0.75, 11), isClass(SMALL), 11),
            line("medium-edge", "transportation", "edge", width(2, 15), isClass(MEDIUM)),
            line("main-edge", "transportation", "edge", width(3, 20), isClass(MAIN)),
            line("small", "transportation", "road", width(0.25, 9), isClass(SMALL), 12),
            line("medium", "transportation", "road", width(1, 13), isClass(MEDIUM), 9),
            line("main", "transportation", "road", width(1.75, 17), isClass(MAIN), 7),
            label("road-name", "transportation_name", 10, 13, isClass([...MAIN, ...MEDIUM, "minor", "path"]), { "symbol-placement": "line", "symbol-spacing": 350 }),
            label("water-name", "water_name", 10, 10, ["==", ["geometry-type"], "Point"]),
            label("peak", "mountain_peak", 10, 11, ["has", "name"], {
                "text-field": ["concat", "▲ ", NAME, ["case", ["has", "ele"], ["concat", "\n", ["to-string", ["get", "ele"]], " m"], ""]] as ExpressionSpecification,
            }),
            label("suburb", "place", 10, 12, isClass(["suburb", "quarter", "neighbourhood", "hamlet"])),
            label("village", "place", 11, 9, isClass(["village"])),
            label("town-name", "place", 12, 7, isClass(["town"])),
            label("city", "place", 13, 3, isClass(["city"])),
        ],
    };
}
