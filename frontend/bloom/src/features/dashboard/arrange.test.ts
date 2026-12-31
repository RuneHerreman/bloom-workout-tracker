import { describe, expect, it } from "vitest";
import { hideCard, moveCard, orderedCards, showCard, togglePin, type Layout } from "./arrange.ts";
import { CARDS } from "./cards.ts";

const start: Layout = { hiddenCards: ["KeyLifts"], pinnedCards: ["Sleep", "Volume"], cardOrder: [] };
const habits = (l: Layout) => orderedCards(l.cardOrder).filter(c => ["TrainingDays", "FoodLogging", "WeighIns"].includes(c));

describe("arranging the dashboard", () => {
    it("shows the cards in their usual order until you change it", () => {
        expect(orderedCards([])).toEqual(CARDS.map(c => c.key));
    });

    it("keeps your order, puts a card it doesn't know after the one it normally follows, and drops repeats and cards that are gone", () => {
        const known = orderedCards([]).reverse().filter(c => c !== "Volume");
        const order = orderedCards([...known, known[0], "Records" as never]);
        expect(order).toHaveLength(CARDS.length);
        expect(order[order.indexOf("Workouts") + 1]).toBe("Volume");
        expect(order.filter(c => c !== "Volume")).toEqual(known);
    });

    it("drops a card where it is let go, forwards and backwards", () => {
        expect(habits(moveCard(start, "TrainingDays", "WeighIns"))).toEqual(["FoodLogging", "WeighIns", "TrainingDays"]);
        expect(habits(moveCard(start, "WeighIns", "TrainingDays"))).toEqual(["WeighIns", "TrainingDays", "FoodLogging"]);
        expect(moveCard(start, "Sleep", "Volume").pinnedCards).toEqual(["Volume", "Sleep"]);
    });

    it("pins a card dragged up, at the card it is dropped on or at the end", () => {
        expect(moveCard(start, "Goals", "Volume").pinnedCards).toEqual(["Sleep", "Goals", "Volume"]);
        expect(moveCard(start, "Goals", "pinned").pinnedCards).toEqual(["Sleep", "Volume", "Goals"]);
    });

    it("unpins a card dragged back to its own section", () => {
        const back = moveCard(start, "Volume", "Workouts");
        expect(back.pinnedCards).toEqual(["Sleep"]);
        expect(back.cardOrder.indexOf("Volume")).toBe(back.cardOrder.indexOf("Workouts") - 1);
        expect(moveCard(start, "Volume", "section:training").pinnedCards).toEqual(["Sleep"]);
    });

    it("changes nothing over another section, itself or the pinned cards it is already in", () => {
        for (const target of ["Calories", "section:nutrition", "Volume", "pinned"] as const) expect(moveCard(start, "Volume", target)).toBe(start);
    });

    it("hides a pinned card for good, and shows it again in its section", () => {
        const hidden = hideCard(start, "Sleep");
        expect(hidden).toMatchObject({ hiddenCards: ["KeyLifts", "Sleep"], pinnedCards: ["Volume"] });
        expect(showCard(hidden, "Sleep")).toMatchObject({ hiddenCards: ["KeyLifts"], pinnedCards: ["Volume"] });
    });

    it("pins at the end and unpins", () => {
        expect(togglePin(start, "Goals").pinnedCards).toEqual(["Sleep", "Volume", "Goals"]);
        expect(togglePin(start, "Sleep").pinnedCards).toEqual(["Volume"]);
    });
});
