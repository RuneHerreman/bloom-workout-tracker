import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { createBarcodeDetector, isBarcode } from "../barcode.ts";

interface BarcodeScannerProps {
    onDetected: (barcode: string) => void;
    onCancel: () => void;
}

/** Back camera with a scan loop; the first readable barcode closes it. Only shown where canScanBarcodes() is true. */
function BarcodeScanner({ onDetected, onCancel }: BarcodeScannerProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [error, setError] = useState<string | null>(null);
    const detected = useRef(onDetected);
    useEffect(() => { detected.current = onDetected; }, [onDetected]);

    useEffect(() => {
        let stream: MediaStream | null = null;
        let timer: number | undefined;
        let stopped = false;

        async function start() {
            try {
                const detector = await createBarcodeDetector();
                stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
                if (stopped) return;
                const video = videoRef.current!;
                video.srcObject = stream;
                await video.play();
                timer = window.setInterval(async () => {
                    if (video.readyState < 2) return;
                    const codes = await detector.detect(video).catch(() => []);
                    const code = codes.map(c => c.rawValue.trim()).find(isBarcode);
                    if (code && !stopped) {
                        stopped = true;
                        detected.current(code);
                    }
                }, 250);
            } catch (e) {
                const name = (e as { name?: string })?.name;
                setError(name === "NotAllowedError"
                    ? "Bloom isn't allowed to use the camera. Allow it in your browser, or type the number instead."
                    : "The camera couldn't start. Type the number on the package instead.");
            }
        }

        start();
        return () => {
            stopped = true;
            window.clearInterval(timer);
            stream?.getTracks().forEach(t => t.stop());
        };
    }, []);

    return (
        <div className="food-scanner">
            {error ? (
                <p className="food-error" role="alert">{error}</p>
            ) : (
                <>
                    <div className="food-scanner-frame">
                        <video ref={videoRef} muted playsInline aria-label="Camera view for the barcode" />
                        <span className="food-scanner-guide" aria-hidden />
                    </div>
                    <p className="tool-hint" role="status">Hold the barcode inside the frame.</p>
                </>
            )}
            <div className="food-actions">
                <button type="button" className="food-text-btn" onClick={onCancel}><ChevronLeft size={14} aria-hidden /> Type it instead</button>
            </div>
        </div>
    );
}

export default BarcodeScanner;
