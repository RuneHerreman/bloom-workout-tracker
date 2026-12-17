import type { StyleSpecification } from "maplibre-gl";

// The base map under every route: OpenFreeMap's vector tiles (OpenStreetMap data, no key) drawn by MapLibre with
// Bloom's own minimal style. Land, water, green and roads only: no labels, icons or borders, so the route is the
// focus. Colours come from the --map-* tokens in shared.css, so dark mode is its own style, not an inverted image.

export const MAP_SOURCE = "https://tiles.openfreemap.org/planet";

export const MAP_ATTRIBUTION =
    '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> ' +
    '&copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> ' +
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

const MAJOR = ["motorway", "trunk", "primary", "secondary", "tertiary"];
const MINOR = ["minor", "service"];

/** A width that grows with the zoom, from `low` px at z10 to `high` px at z18. */
const width = (low: number, high: number) =>
    ["interpolate", ["exponential", 1.6], ["zoom"], 10, low, 18, high] as unknown as number;

/** The style, in the theme the page has now (read from the CSS tokens). */
export function mapStyle(): StyleSpecification {
    const css = getComputedStyle(document.documentElement);
    const token = (name: string) => css.getPropertyValue(`--map-${name}`).trim();
    return {
        version: 8,
        sources: { omt: { type: "vector", url: MAP_SOURCE } },
        layers: [
            { id: "land", type: "background", paint: { "background-color": token("land") } },
            {
                id: "green", type: "fill", source: "omt", "source-layer": "landcover",
                filter: ["in", ["get", "class"], ["literal", ["wood", "grass", "farmland"]]],
                paint: { "fill-color": token("green") },
            },
            { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": token("green") } },
            { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": token("water") } },
            {
                id: "waterway", type: "line", source: "omt", "source-layer": "waterway", minzoom: 11,
                filter: ["in", ["get", "class"], ["literal", ["river", "canal"]]],
                paint: { "line-color": token("water"), "line-width": width(0.75, 4) },
            },
            {
                id: "building", type: "fill", source: "omt", "source-layer": "building", minzoom: 15,
                paint: { "fill-color": token("building") },
            },
            {
                id: "road-minor", type: "line", source: "omt", "source-layer": "transportation", minzoom: 13,
                filter: ["in", ["get", "class"], ["literal", MINOR]],
                layout: { "line-cap": "round", "line-join": "round" },
                paint: { "line-color": token("road"), "line-width": width(0.5, 6) },
            },
            {
                id: "road-major", type: "line", source: "omt", "source-layer": "transportation",
                filter: ["in", ["get", "class"], ["literal", MAJOR]],
                layout: { "line-cap": "round", "line-join": "round" },
                paint: { "line-color": token("road-major"), "line-width": width(1, 10) },
            },
        ],
    };
}
