// The picture you can share from the year in review.
//
// What goes on it is decided here, by `buildShareCard`, and nowhere else: the calendar of training days, a handful of
// totals and one or two highlights. It is built from plain strings and day levels, so there is no route, map, coordinate
// or place to leak, and no body numbers (weight, body fat, calories) whatever your Sensitive numbers setting says. Cardio
// figures only appear when the cardio module is on. `drawShareCard` then paints that data onto a canvas.

import type { PeriodPr } from "../review/api.ts";
import { formatKg, formatMinutes, formatNumber, signed } from "../review/format.ts";
import { MAX_CREDIBLE_KG } from "../../utils/bodyMath.ts";
import type { YearInReview } from "./api.ts";
import { buildHeatmap, type HeatCell } from "./heatmap.ts";
import {t, tn} from "../../i18n/index.ts";
import { locale } from "../../i18n/index.ts";

export interface ShareCardStat { label: string; value: string }

export interface ShareCard {
    year: number;
    title: string;
    subtitle: string;
    stats: ShareCardStat[];
    highlights: ShareCardStat[];
    /** The year's training days: weeks[w][d], Monday first, as in the heatmap. */
    weeks: HeatCell["level"][][];
}

export interface ShareCardOptions {
    /** modules.cardio: without it no distance goes on the card. */
    showCardio: boolean;
}

export const monthName = (month: number) => month >= 1 && month <= 12 ? new Date(2000, month - 1, 1).toLocaleDateString(locale(), { month: "long" }) : "";

/** Strength sets have no clock, so with them in it the time is an estimate and reads as one. */
export const trainedTime = (data: YearInReview) =>
    data.current.sets > 0 && data.trainingMinutes >= 60 ? t("about {value} h", { value: formatNumber(data.trainingMinutes / 60, 0) }) : formatMinutes(data.trainingMinutes);

/** The records with the biggest jump first; a weight nobody lifts is a typo, and from nothing to something is a start, not a gain. */
export const biggestGains = (prs: PeriodPr[]) =>
    prs.filter(p => p.weightKg <= MAX_CREDIBLE_KG && p.previousBestKg > 0).sort((a, b) => (b.weightKg - b.previousBestKg) - (a.weightKg - a.previousBestKg));

export function buildShareCard(data: YearInReview, options: ShareCardOptions): ShareCard {
    const { current } = data;
    const stats: ShareCardStat[] = [];
    if (current.volumeKg > 0) stats.push({ label: t("Lifted"), value: formatKg(current.volumeKg) });
    if (data.trainingMinutes > 0) stats.push({ label: t("Time trained"), value: trainedTime(data) });
    if (options.showCardio && current.cardio.distanceKm > 0) stats.push({ label: t("Distance"), value: `${formatNumber(current.cardio.distanceKm, 0)} km` });
    if (data.longestStreak.days > 0) stats.push({ label: t("Longest streak"), value: tn(data.longestStreak.days, "{count} day", "{count} days") });
    if (data.prs.length > 0) stats.push({ label: t("Records"), value: formatNumber(data.prs.length, 0) });
    if (data.bestMonth) stats.push({ label: t("Best month"), value: monthName(data.bestMonth.month) });

    const highlights: ShareCardStat[] = [];
    const gain = biggestGains(data.prs)[0];
    if (gain) highlights.push({ label: t("Biggest gain, {value} kg", { value: signed(gain.weightKg - gain.previousBestKg) }), value: gain.exerciseName });
    if (data.topExercises[0]) highlights.push({ label: t("Most trained"), value: data.topExercises[0].name });

    return {
        year: data.year,
        title: t("{year} in review", { year: data.year }),
        subtitle: t("{value} on {value2}", { value: tn(current.sessions, "{count} workout", "{count} workouts"), value2: tn(current.activeDays, "{count} day", "{count} days") }),
        stats,
        highlights,
        weeks: buildHeatmap(data.year, data.activeDays).weeks.map(w => w.map(c => c.level)),
    };
}

/** Colours and font, read from the app's CSS tokens so the picture matches the theme you are looking at. */
export interface CardPalette {
    page: string;
    card: string;
    rest: string;
    primary: string;
    ink: string;
    inkMuted: string;
    sans: string;
}

export function readPalette(root: HTMLElement = document.documentElement): CardPalette {
    const css = getComputedStyle(root);
    const token = (name: string) => css.getPropertyValue(name).trim();
    return {
        page: token("--surface-light"),
        card: token("--surface-lighter"),
        rest: token("--grey-light"),
        primary: token("--primary-light"),
        ink: token("--dark-text"),
        inkMuted: token("--ink-muted"),
        sans: token("--sans"),
    };
}

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const PAD = 80;
const INNER = CARD_WIDTH - PAD * 2;

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
    if (ctx.measureText(text).width <= width) return text;
    let entry = text;
    while (entry.length > 1 && ctx.measureText(`${entry}…`).width > width) entry = entry.slice(0, -1);
    return `${entry.trimEnd()}…`;
}

export function drawShareCard(ctx: CanvasRenderingContext2D, card: ShareCard, p: CardPalette) {
    const text = (value: string, x: number, y: number, size: number, weight: number, colour: string, width = INNER) => {
        ctx.font = `${weight} ${size}px ${p.sans}`;
        ctx.fillStyle = colour;
        ctx.fillText(fit(ctx, value, width), x, y);
    };
    const box = (x: number, y: number, w: number, h: number, r: number, colour: string) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    };

    ctx.textBaseline = "alphabetic";
    box(0, 0, CARD_WIDTH, CARD_HEIGHT, 0, p.page);
    ctx.textAlign = "right";
    text("Bloom", CARD_WIDTH - PAD, 156, 44, 600, p.primary);
    ctx.textAlign = "left";
    text(card.title, PAD, 160, 92, 600, p.ink, INNER - 160);
    text(card.subtitle, PAD, 222, 40, 500, p.inkMuted);

    // The year in two halves, so a day is big enough to see.
    const half = Math.ceil(card.weeks.length / 2);
    const gap = 7;
    const cell = (INNER - gap * (half - 1)) / half;
    const step = cell + gap;
    const strength = { 0: 0, 1: 0.45, 2: 0.75, 3: 1 } as const;
    card.weeks.forEach((week, w) => week.forEach((level, d) => {
        if (level < 0) return;
        const x = PAD + (w % half) * step;
        const y = 282 + (w < half ? 0 : 7 * step + 22) + d * step;
        box(x, y, cell, cell, 6, p.rest);
        if (level === 0) return;
        ctx.globalAlpha = strength[level as 1 | 2 | 3];
        box(x, y, cell, cell, 6, p.primary);
        ctx.globalAlpha = 1;
    }));

    // Totals, three to a row.
    let y = 282 + 14 * step + 22 + 34;
    const tileGap = 20;
    const tileH = 138;
    const rows = Math.ceil(card.stats.length / 3);
    card.stats.forEach((stat, i) => {
        const row = Math.floor(i / 3);
        const inRow = row === rows - 1 ? card.stats.length - row * 3 : 3;
        const tileW = (INNER - tileGap * (inRow - 1)) / inRow;
        const x = PAD + (i % 3) * (tileW + tileGap);
        const top = y + row * (tileH + tileGap);
        box(x, top, tileW, tileH, 24, p.card);
        text(stat.label, x + 26, top + 48, 27, 500, p.inkMuted, tileW - 52);
        text(stat.value, x + 26, top + 104, 44, 600, p.ink, tileW - 52);
    });
    y += rows * (tileH + tileGap) + 48;

    const colW = (INNER - 40) / Math.max(1, card.highlights.length);
    card.highlights.forEach((h, i) => {
        const x = PAD + i * (colW + 40);
        text(h.label, x, y, 27, 500, p.inkMuted, colW);
        text(h.value, x, y + 46, 36, 600, p.ink, colW);
    });

}

/** Paints the card and encodes it as a PNG. Browser only (needs a canvas). */
export async function renderShareCardPng(card: ShareCard): Promise<Blob> {
    await document.fonts?.ready;
    const canvas = document.createElement("canvas");
    canvas.width = CARD_WIDTH;
    canvas.height = CARD_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(t("Canvas isn't available in this browser."));
    drawShareCard(ctx, card, readPalette());
    return new Promise((resolve, reject) =>
        canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error(t("Couldn't create the image.")))), "image/png"));
}
