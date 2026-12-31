import type { DashboardCard, Preferences } from "../settings/types.ts";
import { CARD_BY_KEY, CARDS, type SectionKey } from "./cards.ts";

/** Which cards show and where: what editing the dashboard changes. */
export type Layout = Pick<Preferences["dashboard"], "hiddenCards" | "pinnedCards" | "cardOrder">;

/** What a card can be dragged onto: another card, the pinned section or its own section. */
export type DropTarget = DashboardCard | "pinned" | `section:${SectionKey}`;

const without = (cards: DashboardCard[], card: DashboardCard) => cards.filter(c => c !== card);
/** `card` takes the place of `at`: past it when it came from before it, so it always lands where it's dropped. */
function place(cards: DashboardCard[], card: DashboardCard, at: DashboardCard) {
    const from = cards.indexOf(card), to = cards.indexOf(at), rest = without(cards, card);
    rest.splice(from >= 0 && from < to ? to : rest.indexOf(at), 0, card);
    return rest;
}

/** Every card in your order; one the saved order doesn't know yet (new in Bloom) comes after the card it normally follows. */
export function orderedCards(saved: DashboardCard[]): DashboardCard[] {
    const out = saved.filter((c, i) => CARD_BY_KEY[c] && saved.indexOf(c) === i);
    CARDS.forEach(({ key, section }, i) => {
        if (out.includes(key)) return;
        const previous = CARDS.slice(0, i).reverse().find(c => c.section === section);
        const next = out.findIndex(c => CARD_BY_KEY[c].section === section);
        out.splice(previous ? out.indexOf(previous.key) + 1 : next < 0 ? out.length : next, 0, key);
    });
    return out;
}

export const hideCard = (l: Layout, card: DashboardCard): Layout =>
    ({ ...l, hiddenCards: [...without(l.hiddenCards, card), card], pinnedCards: without(l.pinnedCards, card) });

export const showCard = (l: Layout, card: DashboardCard): Layout => ({ ...l, hiddenCards: without(l.hiddenCards, card) });

export const togglePin = (l: Layout, card: DashboardCard): Layout =>
    ({ ...l, pinnedCards: l.pinnedCards.includes(card) ? without(l.pinnedCards, card) : [...l.pinnedCards, card] });

/** The layout with `card` dragged onto `target`; the same layout when that changes nothing (a card stays in its section). */
export function moveCard(l: Layout, card: DashboardCard, target: DropTarget): Layout {
    const pinned = l.pinnedCards.includes(card), section = CARD_BY_KEY[card].section;
    if (target === card) return l;
    if (target === "pinned") return pinned ? l : togglePin(l, card);
    if (target.startsWith("section:")) return pinned && target === `section:${section}` ? togglePin(l, card) : l;
    const over = target as DashboardCard;
    if (l.pinnedCards.includes(over)) return { ...l, pinnedCards: place(l.pinnedCards, card, over) };
    if (CARD_BY_KEY[over].section !== section) return l;
    const order = orderedCards(l.cardOrder);
    return { ...l, pinnedCards: without(l.pinnedCards, card), cardOrder: place(pinned ? without(order, card) : order, card, over) };
}
