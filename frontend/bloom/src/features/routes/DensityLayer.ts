import L from "leaflet";
import { buildLookup, PASS_ALPHA } from "./densityRamp.ts";
import type { ExplorerRoute } from "./routeGeometry.ts";

const PAD = 0.3; // the canvases extend this fraction of the viewport past each edge, so panning shows no blank strip
const HIGHLIGHT = "#E9762B";

export interface DensityState {
    routes: readonly ExplorerRoute[];
    selectedId: string | null;
    dark: boolean;
}

/**
 * Draws every route into one canvas and colours it by how often each pixel was passed over
 * (alpha accumulation, then a colour lookup). One canvas pass replaces hundreds of SVG paths,
 * which is what keeps 300+ activities fast. The selected route gets its own sharp canvas on top.
 * Needs `zoomAnimation: false` on the map: the canvases are redrawn after each move, not scaled mid-zoom.
 */
export class DensityLayer extends L.Layer {
    private state: DensityState = { routes: [], selectedId: null, dark: false };
    private box?: HTMLDivElement;
    private density?: HTMLCanvasElement;
    private top?: HTMLCanvasElement;
    private scratch = document.createElement("canvas");
    private raf = 0;
    private lut = buildLookup(false);
    private lutDark = false;
    /** Milliseconds the last full draw took. */
    lastDrawMs = 0;
    onDrawn?: (ms: number) => void;

    update(state: DensityState): void {
        this.state = state;
        this.schedule();
    }

    override onAdd(map: L.Map): this {
        this.box = L.DomUtil.create("div", "route-density-box");
        this.density = L.DomUtil.create("canvas", "route-density-canvas", this.box);
        this.top = L.DomUtil.create("canvas", "route-density-canvas", this.box);
        this.box.setAttribute("aria-hidden", "true");
        map.getPane("overlayPane")!.appendChild(this.box);
        map.on("moveend resize", this.schedule, this);
        this.schedule();
        return this;
    }

    override onRemove(map: L.Map): this {
        map.off("moveend resize", this.schedule, this);
        cancelAnimationFrame(this.raf);
        this.box?.remove();
        return this;
    }

    private schedule = (): void => {
        cancelAnimationFrame(this.raf);
        this.raf = requestAnimationFrame(() => this.draw());
    };

    /** Draws now (tests and perf checks call this directly). */
    draw(): void {
        const map = this._map as L.Map | undefined;
        if (!map || !this.box || !this.density || !this.top) return;
        const t0 = performance.now();
        const size = map.getSize();
        const padX = Math.round(size.x * PAD), padY = Math.round(size.y * PAD);
        const w = size.x + padX * 2, h = size.y + padY * 2;
        const topLeft = map.containerPointToLayerPoint([-padX, -padY]);
        L.DomUtil.setPosition(this.box, topLeft);

        const { routes, selectedId, dark } = this.state;
        const zoom = map.getZoom();
        const scale = 256 * 2 ** zoom;
        const origin = map.getPixelOrigin();
        const ox = origin.x + topLeft.x, oy = origin.y + topLeft.y;
        const view = { w, h };

        // 1. accumulate passes as alpha on a scratch canvas
        const sc = this.scratch;
        sc.width = w; sc.height = h;
        const sctx = sc.getContext("2d")!;
        sctx.lineCap = "round";
        sctx.lineJoin = "round";
        sctx.lineWidth = Math.min(4, Math.max(1.6, 1.6 + (zoom - 10) * 0.4));
        sctx.strokeStyle = `rgba(0,0,0,${PASS_ALPHA})`;
        for (const r of routes) {
            if (!this.inView(r, scale, ox, oy, view)) continue;
            this.trace(sctx, r, scale, ox, oy);
            sctx.stroke();
        }

        // 2. colour by accumulated alpha
        if (this.lutDark !== dark) { this.lut = buildLookup(dark); this.lutDark = dark; }
        const image = sctx.getImageData(0, 0, w, h);
        const px = image.data, lut = this.lut;
        for (let i = 3; i < px.length; i += 4) {
            const a = px[i];
            if (a === 0) continue;
            const k = a * 4;
            px[i - 3] = lut[k]; px[i - 2] = lut[k + 1]; px[i - 1] = lut[k + 2]; px[i] = lut[k + 3];
        }
        const d = this.density;
        d.width = w; d.height = h;
        d.style.width = `${w}px`; d.style.height = `${h}px`;
        const dctx = d.getContext("2d")!;
        dctx.putImageData(image, 0, 0);
        d.style.opacity = selectedId ? "0.45" : "1";

        // 3. the selected route, sharp (device pixel ratio) and on top
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const t = this.top;
        t.width = Math.round(w * ratio); t.height = Math.round(h * ratio);
        t.style.width = `${w}px`; t.style.height = `${h}px`;
        const tctx = t.getContext("2d")!;
        const selected = selectedId ? routes.find(r => r.id === selectedId) : undefined;
        if (selected) {
            tctx.scale(ratio, ratio);
            tctx.lineCap = "round";
            tctx.lineJoin = "round";
            this.trace(tctx, selected, scale, ox, oy);
            tctx.lineWidth = 7; tctx.strokeStyle = dark ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.9)"; tctx.stroke();
            tctx.lineWidth = 3.5; tctx.strokeStyle = HIGHLIGHT; tctx.stroke();
        }

        this.lastDrawMs = performance.now() - t0;
        this.onDrawn?.(this.lastDrawMs);
    }

    private trace(ctx: CanvasRenderingContext2D, r: ExplorerRoute, scale: number, ox: number, oy: number): void {
        const c = r.coords;
        ctx.beginPath();
        for (let i = 0; i < c.length; i += 2) {
            const x = ((c[i + 1] + 180) / 360) * scale - ox;
            const sin = Math.sin((c[i] * Math.PI) / 180);
            const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale - oy;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
    }

    private inView(r: ExplorerRoute, scale: number, ox: number, oy: number, view: { w: number; h: number }): boolean {
        const b = r.bounds;
        const x0 = ((b.west + 180) / 360) * scale - ox, x1 = ((b.east + 180) / 360) * scale - ox;
        const yOf = (lat: number) => {
            const sin = Math.sin((lat * Math.PI) / 180);
            return (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale - oy;
        };
        const y0 = yOf(b.north), y1 = yOf(b.south);
        return x1 >= -8 && x0 <= view.w + 8 && y1 >= -8 && y0 <= view.h + 8;
    }
}
