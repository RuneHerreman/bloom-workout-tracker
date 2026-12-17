/**
 * Voice input for quick-log on the Web Speech API. Feature-detected only: where the API is missing, or where it
 * is present but doesn't work (an iOS home-screen app), the mic is simply not offered.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {t} from "../../i18n/index.ts";

interface SpeechAlternative { transcript: string }
interface SpeechResultLike { isFinal: boolean; 0: SpeechAlternative }
interface SpeechEventLike { resultIndex: number; results: ArrayLike<SpeechResultLike> }

export interface SpeechRecognitionLike {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    /** Chromium: recognise on the device when the language pack is installed. */
    processLocally?: boolean;
    start(): void;
    stop(): void;
    abort(): void;
    onresult: ((e: SpeechEventLike) => void) | null;
    onerror: ((e: { error: string }) => void) | null;
    onend: (() => void) | null;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface SpeechWindow {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
    navigator?: { standalone?: boolean; language?: string };
}

/** The recogniser constructor, or null where voice input isn't available. */
export function speechRecognitionCtor(win: SpeechWindow | undefined = typeof window === "undefined" ? undefined : window as unknown as SpeechWindow): SpeechRecognitionCtor | null {
    if (!win) return null;
    // iOS home-screen apps expose the API but never deliver results; `navigator.standalone` only exists there.
    if (win.navigator?.standalone === true) return null;
    return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

/** What the recogniser heard, tidied for the parser: no sentence punctuation, single spaces. */
export function cleanTranscript(text: string): string {
    return text.replace(/[.!?]+(?=\s|$)/g, "").replace(/\s+/g, " ").trim();
}

export function speechErrorMessage(code: string): string {
    switch (code) {
        case "not-allowed":
        case "service-not-allowed": return t("Microphone access is blocked. Allow it in your browser's site settings.");
        case "no-speech": return t("Didn't hear anything. Tap the microphone and try again.");
        case "audio-capture": return t("No microphone found.");
        case "network": return t("The speech service can't be reached. Check your connection.");
        default: return t("Voice input didn't work. You can type it instead.");
    }
}

export type SpeechState = "idle" | "listening";

/** `onText` gets the transcript so far; `final` is true for the last one of a phrase. */
export function useSpeechInput(onText: (text: string, final: boolean) => void) {
    const Ctor = speechRecognitionCtor();
    const [state, setState] = useState<SpeechState>("idle");
    const [error, setError] = useState<string | null>(null);
    const recRef = useRef<SpeechRecognitionLike | null>(null);
    const onTextRef = useRef(onText);
    const startRef = useRef<(local: boolean) => void>(() => undefined);
    useEffect(() => { onTextRef.current = onText; });
    useEffect(() => () => recRef.current?.abort(), []);

    const start = useCallback((local = true) => {
        if (!Ctor) return;
        recRef.current?.abort();
        const rec = new Ctor();
        rec.lang = navigator.language || "en-US";
        rec.continuous = false;
        rec.interimResults = true;
        // Only where the browser knows the option; a missing language pack falls back to the vendor service below.
        if (local && "processLocally" in rec) rec.processLocally = true;
        let retried = false;
        rec.onresult = e => {
            let text = "";
            let final = false;
            for (let i = 0; i < e.results.length; i++) { text += e.results[i][0].transcript; final = e.results[i].isFinal; }
            onTextRef.current(text, final);
        };
        rec.onerror = e => {
            if (e.error === "language-not-supported" && local) { retried = true; startRef.current(false); return; }
            if (e.error !== "aborted") setError(speechErrorMessage(e.error));
        };
        rec.onend = () => { if (!retried && recRef.current === rec) { setState("idle"); recRef.current = null; } };
        recRef.current = rec;
        setError(null);
        try { rec.start(); setState("listening"); } catch { setError(speechErrorMessage("")); setState("idle"); }
    }, [Ctor]);
    useEffect(() => { startRef.current = start; }, [start]);

    const stop = useCallback(() => { recRef.current?.stop(); }, []);
    return { supported: Ctor !== null, state, error, start: () => start(), stop };
}
