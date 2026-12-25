import Button from "../../../components/ui/Button.tsx";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Camera } from "../../../components/icons/index.tsx";
import { canScanLive, createBarcodeDetector, isBarcode, readBarcodeFromImage } from "../barcode.ts";
import {t} from "../../../i18n/index.ts";

interface BarcodeScannerProps {
    onDetected: (barcode: string) => void;
    onCancel: () => void;
}

/** Back camera with a scan loop; the first readable barcode closes it. Only shown where canScanBarcodes() is true. */
function BarcodeScanner({ onDetected, onCancel }: BarcodeScannerProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [error, setError] = useState<string | null>(null);
    const [reading, setReading] = useState(false);
    const [photoMiss, setPhotoMiss] = useState(false);
    const live = canScanLive();
    const detected = useRef(onDetected);
    useEffect(() => { detected.current = onDetected; }, [onDetected]);

    async function onPhoto(file: File | undefined) {
        if (!file) return;
        setReading(true);
        setPhotoMiss(false);
        const code = await readBarcodeFromImage(file).catch(() => null);
        setReading(false);
        if (code) detected.current(code); else setPhotoMiss(true);
    }

    useEffect(() => {
        if (!live) return;
        let stream: MediaStream | null = null;
        let timer: number | undefined;
        let stopped = false;

        async function start() {
            try {
                const detector = await createBarcodeDetector();
                stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
                if (stopped) return;
                const video = videoRef.current!;
                video.srcObject = stream;
                await video.play();
                // Continuous autofocus where the camera offers it (not in every browser's types).
                await stream.getVideoTracks()[0]?.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
                const scan = async () => {
                    if (stopped) return;
                    if (video.readyState >= 2) {
                        const codes = await detector.detect(video).catch(() => []);
                        const code = codes.map(c => c.rawValue.trim()).find(isBarcode);
                        if (code && !stopped) {
                            stopped = true;
                            detected.current(code);
                            return;
                        }
                    }
                    timer = window.setTimeout(scan, 150);
                };
                void scan();
            } catch (e) {
                const name = (e as { name?: string })?.name;
                setError(name === "NotAllowedError"
                    ? t("Bloom isn't allowed to use the camera. Allow it in your browser, or type the number instead.")
                    : t("The camera couldn't start. Type the number on the package instead."));
            }
        }

        start();
        return () => {
            stopped = true;
            window.clearTimeout(timer);
            stream?.getTracks().forEach(entry => entry.stop());
        };
    }, [live]);

    return (
        <div className="food-scanner">
            {error && <p className="ui-field-hint error" role="alert">{error}</p>}
            {(!live || error) && (
                <div className="food-actions">
                    <label className="ui-btn primary food-photo-btn">
                        <Camera aria-hidden /> <span className="ui-btn-label">{reading ? t("Reading…") : t("Take a photo of the barcode")}</span>
                        <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={reading}
                            onChange={e => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
                    </label>
                    {!live && <p className="ui-field-hint">{t("Live scanning needs HTTPS, so Bloom opens your camera app instead.")}</p>}
                    {photoMiss && <p className="ui-field-hint error" role="alert">{t("No barcode found. Get closer, keep it flat and sharp, and try again.")}</p>}
                </div>
            )}
            {live && !error && (
                <>
                    <div className="food-scanner-frame">
                        <video ref={videoRef} muted playsInline aria-label={t("Camera view for the barcode")} />
                        <span className="food-scanner-guide" aria-hidden />
                    </div>
                    <p className="ui-field-hint" role="status">{t("Hold the barcode inside the frame.")}</p>
                </>
            )}
            <div className="food-actions">
                <Button variant="ghost" icon={<ChevronLeft size={14} aria-hidden />} onClick={onCancel}>{t("Type it instead")}</Button>
            </div>
        </div>
    );
}

export default BarcodeScanner;
