/** The browser's own BarcodeDetector (Chromium on Android, macOS and ChromeOS). Not in TypeScript's DOM types yet. */
interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect(source: HTMLVideoElement): Promise<DetectedBarcode[]> }
type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

/** A barcode as Bloom accepts it: 6 to 14 digits (EAN-8, UPC, EAN-13, GTIN-14 and short store codes). */
export const isBarcode = (text: string) => /^\d{6,14}$/.test(text);

function detectorClass(): BarcodeDetectorConstructor | undefined {
    return (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
}

/**
 * The camera needs HTTPS (or localhost) and a camera API. Reading the barcode works everywhere: the browser's own
 * BarcodeDetector where there is one (Chrome on Android), otherwise a WebAssembly reader (iPhone, Firefox, desktop).
 */
export function canScanBarcodes(): boolean {
    return typeof window !== "undefined" && window.isSecureContext
        && typeof navigator.mediaDevices?.getUserMedia === "function";
}

/**
 * A detector for food barcodes. The WebAssembly reader is only downloaded when the camera opens, and from Bloom
 * itself (not a CDN), so a self-hosted Bloom works offline and nothing leaves your server.
 */
export async function createBarcodeDetector(): Promise<BarcodeDetectorLike> {
    const Native = detectorClass();
    if (Native) {
        const supported = await (Native as unknown as { getSupportedFormats?: () => Promise<string[]> }).getSupportedFormats?.().catch(() => []) ?? [];
        if (FORMATS.some(f => supported.includes(f))) return new Native({ formats: FORMATS });
    }
    const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
        import("barcode-detector/ponyfill"),
        import("zxing-wasm/reader/zxing_reader.wasm?url"),
    ]);
    prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) } });
    return new BarcodeDetector({ formats: FORMATS as never }) as unknown as BarcodeDetectorLike;
}
