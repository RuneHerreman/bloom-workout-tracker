/** The browser's own BarcodeDetector (Chromium on Android, macOS and ChromeOS). Not in TypeScript's DOM types yet. */
interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect(source: ImageBitmapSource): Promise<DetectedBarcode[]> }
type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

/** A barcode as Bloom accepts it: 6 to 14 digits (EAN-8, UPC, EAN-13, GTIN-14 and short store codes). */
export const isBarcode = (text: string) => /^\d{6,14}$/.test(text);

function detectorClass(): BarcodeDetectorConstructor | undefined {
    return (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
}

/**
 * Scanning is offered everywhere there is a browser. The live camera view needs HTTPS (or localhost) and getUserMedia;
 * without them (plain http on the LAN) the scanner falls back to the phone's camera app through a file input with
 * `capture`, which works on http, and reads the barcode from the photo.
 */
export function canScanBarcodes(): boolean {
    return typeof window !== "undefined" && typeof createImageBitmap === "function";
}

/** Whether the live camera view works here (secure context plus a camera API). */
export function canScanLive(): boolean {
    return typeof window !== "undefined" && window.isSecureContext
        && typeof navigator.mediaDevices?.getUserMedia === "function";
}

/** The first food barcode in a photo, or null. */
export async function readBarcodeFromImage(file: Blob): Promise<string | null> {
    const detector = await createBarcodeDetector();
    const bitmap = await createImageBitmap(file);
    try {
        const codes = await detector.detect(bitmap);
        return codes.map(c => c.rawValue.trim()).find(isBarcode) ?? null;
    } finally {
        bitmap.close();
    }
}

/** How much of the picture zxing gets: sharp enough for a barcode, small enough to run several passes per second. */
const MAX_SIDE = 1280;
const ZXING_FORMATS = ["EAN-13", "EAN-8", "UPC-A", "UPC-E"] as const;
/**
 * Zxing's default reader misses blurry, low-contrast or glary codes (a phone close up, a barcode shown on another
 * screen) that the other ways of turning the picture black and white read.
 */
const BINARIZERS = ["LocalAverage", "FixedThreshold", "GlobalHistogram", "BoolCast"] as const;

type ZxingReader = typeof import("zxing-wasm/reader");
let zxing: Promise<ZxingReader> | undefined;

/** The WebAssembly reader, downloaded once and from Bloom itself (not a CDN), so a self-hosted Bloom works offline. */
function loadZxing(): Promise<ZxingReader> {
    zxing ??= Promise.all([
        import("zxing-wasm/reader"),
        import("zxing-wasm/reader/zxing_reader.wasm?url"),
    ]).then(([reader, { default: wasmUrl }]) => {
        reader.prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) }, fireImmediately: true });
        return reader;
    }, e => { zxing = undefined; throw e; });
    return zxing;
}

function sourceSize(source: ImageBitmapSource): { width: number; height: number } {
    if (source instanceof HTMLVideoElement) return { width: source.videoWidth, height: source.videoHeight };
    const { width, height } = source as ImageBitmap;
    return { width, height };
}

function toImageData(source: ImageBitmapSource): ImageData | null {
    const { width, height } = sourceSize(source);
    if (!width || !height) return null;
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(source as CanvasImageSource, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * A detector for food barcodes: the browser's own where it reads EAN/UPC (fast, Android and macOS), otherwise, or when
 * it finds nothing, zxing in WebAssembly with a second, harder pass for blurry frames.
 */
export async function createBarcodeDetector(): Promise<BarcodeDetectorLike> {
    const Native = detectorClass();
    let native: BarcodeDetectorLike | null = null;
    if (Native) {
        const supported = await (Native as unknown as { getSupportedFormats?: () => Promise<string[]> }).getSupportedFormats?.().catch(() => []) ?? [];
        if (FORMATS.some(f => supported.includes(f))) native = new Native({ formats: FORMATS });
    }
    const reader = await loadZxing();
    return {
        async detect(source) {
            const found = await native?.detect(source).catch(() => []) ?? [];
            if (found.length) return found;
            const image = toImageData(source);
            if (!image) return [];
            for (const binarizer of BINARIZERS) {
                const results = await reader.readBarcodes(image, { formats: [...ZXING_FORMATS], binarizer, tryHarder: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 1 });
                if (results.length) return results.map(r => ({ rawValue: r.text }));
            }
            return [];
        },
    };
}
