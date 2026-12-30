import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeGpx, encodeGpx } from "./api.ts";
import { clearPrefill, isFit, prefillSetFromGpx } from "./gpxUtils.ts";
import { fitSummary, isPacked, MAX_FILE_BYTES, readTrackFile, trackFileError } from "./trackFile.ts";
import reader from "../../../../../src/Bloom.Application/Routes/FitReader.cs?raw";
import track from "../../../../../src/Bloom.Application/Routes/FitTrack.cs?raw";
import upload from "../../../../../src/Bloom.Application/Routes/TrackUpload.cs?raw";

const file = (...parts: (string | number[])[]) => new File(parts.map(p => (typeof p === "string" ? p : new Uint8Array(p))), "ride");
const FIT = [14, 32, 0, 0, 0, 0, 0, 0, 46, 70, 73, 84, 0, 0, 1, 2, 3, 255];
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

async function gzip(bytes: number[]) {
    const stream = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new CompressionStream("gzip"));
    return base64(new Uint8Array(await new Response(stream).arrayBuffer()));
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("a FIT file in the browser", () => {
    it("is told from GPX and TCX by what is in it, not by its name", async () => {
        expect(await isPacked(file(FIT))).toBe(true);
        expect(await isPacked(file([0x1f, 0x8b, 8, 0]))).toBe(true);
        expect(await isPacked(file([0x50, 0x4b, 3, 4]))).toBe(true);
        expect(await isPacked(file("<?xml version=\"1.0\"?><gpx></gpx>"))).toBe(false);
        expect(await isPacked(file(""))).toBe(false);
    });

    it("goes back to the server exactly as it came, so saving again changes nothing", async () => {
        const stored = await gzip(FIT);
        const kept = await decodeGpx(stored);
        expect(isFit(kept)).toBe(true);
        expect(await encodeGpx(kept)).toBe(stored);
    });

    it("leaves GPX as its text", async () => {
        const xml = "<gpx><trk><name>Zürich</name></trk></gpx>";
        const kept = await decodeGpx(await encodeGpx(xml));
        expect(kept).toBe(xml);
        expect(isFit(kept)).toBe(false);
    });
});

describe("reading a file on the server", () => {
    const answer = { file: "QUJD", startedAt: "2026-05-03T07:30:00Z", distanceM: "6000", elapsedSeconds: 1200, elevationGainM: null, polyline: null, loggedAs: [] };

    it("gives the numbers for the card, without a line when there is no GPS", async () => {
        const fetcher = vi.fn(async () => new Response(JSON.stringify(answer)));
        vi.stubGlobal("fetch", fetcher);
        const { file: kept, summary } = await readTrackFile(file(FIT));
        expect(summary).toEqual({ startedAt: answer.startedAt, distanceKm: 6, durationMs: 1_200_000, elevationGainM: 0, line: undefined });
        // Known now: a card that comes back doesn't ask again.
        expect(await fitSummary(kept)).toBe(summary);
        expect(fetcher).toHaveBeenCalledTimes(1);
    });

    it("doesn't send a file over the limit", async () => {
        const fetcher = vi.fn();
        vi.stubGlobal("fetch", fetcher);
        await expect(readTrackFile({ size: MAX_FILE_BYTES + 1 } as Blob)).rejects.toMatchObject({ error: "The file is too large." });
        expect(fetcher).not.toHaveBeenCalled();
    });

    it("says so when Bloom can't be reached", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
        const error = await readTrackFile(file(FIT)).catch(e => e);
        expect(trackFileError(error)).toBe("Can't reach Bloom right now. Check your connection and try again.");
    });

    it("has a sentence for every reason the server refuses a file", () => {
        const reasons = [...(reader + track + upload).matchAll(/InvalidTrackException\("([^"]+)"\)/g)].map(m => m[1]);
        expect(reasons.length).toBeGreaterThan(4);
        const unknown = trackFileError(null);
        for (const reason of reasons) expect(trackFileError({ failure: true, error: reason }), reason).not.toBe(unknown);
        // Anything else (a server error) isn't shown as it is.
        expect(trackFileError({ failure: true, error: "Object reference not set" })).toBe(unknown);
    });
});

describe("taking a file off again", () => {
    const stats = { distanceKm: 21.456, durationMs: 2_700_000, elevationGainM: 60 };
    const empty = { distance: null, distanceUnit: null, duration: null };

    it("takes what it filled in with it", () => {
        expect(clearPrefill(prefillSetFromGpx(empty, stats), stats)).toMatchObject({ distance: null, duration: null });
    });

    it("keeps what was typed", () => {
        expect(clearPrefill({ distance: 20, distanceUnit: "km", duration: "00:44:00" }, stats)).toMatchObject({ distance: 20, duration: "00:44:00" });
    });
});
