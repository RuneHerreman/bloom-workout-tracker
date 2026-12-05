// The picture you can share from the year in review.
//
// What goes on it is decided here, by `buildShareCard`, and nowhere else: a title, a handful of totals and the
// names of your top exercises. It is built from plain strings, so there is no route, map, coordinate or place to
// leak, and no body numbers (weight, body fat, calories) whatever your Sensitive numbers setting says. Cardio
// figures only appear when the cardio module is on. `drawShareCard` then paints that data onto a canvas.

import type { YearInReview } from "./api.ts";
import { formatKg, formatMinutes, formatNumber } from "../review/format.ts";

export interface ShareCardStat { label: string; value: string }

export interface ShareCard {
    year: number;
    title: string;
    stats: ShareCardStat[];
    highlights: string[];
    topExercises: string[];
}

export interface ShareCardOptions {
    /** modules.cardio: without it no distance goes on the card. */
    showCardio: boolean;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (month: number) => MONTHS[month - 1] ?? "";

export function buildShareCard(data: YearInReview, options: ShareCardOptions): ShareCard {
    const { current } = data;
    const stats: ShareCardStat[] = [{ label: "Workouts", value: formatNumber(current.sessions, 0) }];
    if (current.volumeKg > 0) stats.push({ label: "Lifted", value: formatKg(current.volumeKg) });
    if (data.trainingMinutes > 0) stats.push({ label: "Time logged", value: formatMinutes(data.trainingMinutes) });
    if (options.showCardio && current.cardio.distanceKm > 0) stats.push({ label: "Distance", value: `${formatNumber(current.cardio.distanceKm)} km` });
    if (data.longestStreak.days > 0) stats.push({ label: "Longest streak", value: `${data.longestStreak.days} ${data.longestStreak.days === 1 ? "day" : "days"}` });
    if (data.prs.length > 0) stats.push({ label: "Personal records", value: formatNumber(data.prs.length, 0) });

    const highlights: string[] = [];
    if (data.bestMonth) highlights.push(`Best month: ${monthName(data.bestMonth.month)}`);
    if (current.activeDays > 0) highlights.push(`Trained on ${formatNumber(current.activeDays, 0)} days`);

    return {
        year: data.year,
        title: `My ${data.year} on Bloom`,
        stats: stats.slice(0, 6),
        highlights,
        topExercises: data.topExercises.slice(0, 3).map(e => e.name),
    };
}

/** Colours and fonts, read from the app's CSS tokens so the picture matches the theme you are looking at. */
export interface CardPalette {
    surface: string;
    surfaceSunk: string;
    primary: string;
    accent: string;
    ink: string;
    inkMuted: string;
    heading: string;
    border: string;
    serif: string;
    sans: string;
}

export function readPalette(root: HTMLElement = document.documentElement): CardPalette {
    const css = getComputedStyle(root);
    const token = (name: string) => css.getPropertyValue(name).trim();
    return {
        surface: token("--surface-lighter"),
        surfaceSunk: token("--surface-light"),
        primary: token("--primary-light"),
        accent: token("--accent"),
        ink: token("--ink"),
        inkMuted: token("--ink-muted"),
        heading: token("--dark-text"),
        border: token("--border"),
        serif: token("--serif"),
        sans: token("--sans"),
    };
}

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1600;

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
    if (ctx.measureText(text).width <= width) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > width) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
}

export function drawShareCard(ctx: CanvasRenderingContext2D, card: ShareCard, p: CardPalette) {
    const pad = 80;
    ctx.fillStyle = p.surface;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

    // A band of colour at the top, the way the page opens.
    ctx.fillStyle = p.primary;
    ctx.fillRect(0, 0, CARD_WIDTH, 24);

    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = p.inkMuted;
    ctx.font = `500 34px ${p.sans}`;
    ctx.fillText("YEAR IN REVIEW", pad, 130);

    ctx.fillStyle = p.heading;
    ctx.font = `400 120px ${p.serif}`;
    ctx.fillText(fit(ctx, String(card.year), CARD_WIDTH - pad * 2), pad, 260);

    ctx.fillStyle = p.ink;
    ctx.font = `400 44px ${p.serif}`;
    ctx.fillText(fit(ctx, card.title, CARD_WIDTH - pad * 2), pad, 330);

    // Totals: two columns of tiles.
    const tileW = (CARD_WIDTH - pad * 2 - 32) / 2;
    const tileH = 190;
    card.stats.forEach((stat, i) => {
        const x = pad + (i % 2) * (tileW + 32);
        const y = 400 + Math.floor(i / 2) * (tileH + 32);
        ctx.fillStyle = p.surfaceSunk;
        ctx.fillRect(x, y, tileW, tileH);
        ctx.strokeStyle = p.border;
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, tileW, tileH);
        ctx.fillStyle = p.inkMuted;
        ctx.font = `500 30px ${p.sans}`;
        ctx.fillText(fit(ctx, stat.label, tileW - 56), x + 28, y + 56);
        ctx.fillStyle = p.heading;
        ctx.font = `400 76px ${p.serif}`;
        ctx.fillText(fit(ctx, stat.value, tileW - 56), x + 28, y + 150);
    });

    let y = 400 + Math.ceil(card.stats.length / 2) * (tileH + 32) + 40;
    ctx.fillStyle = p.ink;
    ctx.font = `500 36px ${p.sans}`;
    for (const line of card.highlights) {
        ctx.fillText(fit(ctx, line, CARD_WIDTH - pad * 2), pad, y);
        y += 54;
    }

    if (card.topExercises.length > 0) {
        y += 20;
        ctx.fillStyle = p.inkMuted;
        ctx.font = `500 30px ${p.sans}`;
        ctx.fillText("TOP EXERCISES", pad, y);
        y += 56;
        ctx.fillStyle = p.heading;
        ctx.font = `400 46px ${p.serif}`;
        card.topExercises.forEach((name, i) => {
            ctx.fillText(fit(ctx, `${i + 1}. ${name}`, CARD_WIDTH - pad * 2), pad, y);
            y += 64;
        });
    }

    ctx.fillStyle = p.accent;
    ctx.fillRect(pad, CARD_HEIGHT - 150, 72, 6);
    ctx.fillStyle = p.heading;
    ctx.font = `400 52px ${p.serif}`;
    ctx.fillText("Bloom", pad, CARD_HEIGHT - 80);
}

/** Paints the card and encodes it as a PNG. Browser only (needs a canvas). */
export async function renderShareCardPng(card: ShareCard): Promise<Blob> {
    await document.fonts?.ready;
    const canvas = document.createElement("canvas");
    canvas.width = CARD_WIDTH;
    canvas.height = CARD_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas isn't available in this browser.");
    drawShareCard(ctx, card, readPalette());
    return new Promise((resolve, reject) =>
        canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("Couldn't create the image."))), "image/png"));
}
