/** The browser's BarcodeDetector (Chromium on Android, macOS and ChromeOS; Safari 17+). Not in TypeScript's DOM types yet. */
interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect(source: HTMLVideoElement): Promise<DetectedBarcode[]> }
type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

/** A barcode as Bloom accepts it: 6 to 14 digits (EAN-8, UPC, EAN-13, GTIN-14 and short store codes). */
export const isBarcode = (text: string) => /^\d{6,14}$/.test(text);

function detectorClass(): BarcodeDetectorConstructor | undefined {
    return (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
}

/** The camera needs HTTPS (or localhost), a camera API and BarcodeDetector. Elsewhere, people type the number. */
export function canScanBarcodes(): boolean {
    return typeof window !== "undefined" && window.isSecureContext && !!detectorClass()
        && typeof navigator.mediaDevices?.getUserMedia === "function";
}

export function createBarcodeDetector(): BarcodeDetectorLike {
    const Detector = detectorClass();
    if (!Detector) throw new Error("Barcode scanning isn't supported in this browser.");
    return new Detector({ formats: FORMATS });
}
