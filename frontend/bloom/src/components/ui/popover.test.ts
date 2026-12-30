import { expect, it } from "vitest";
import { popoverLeft } from "./popover.ts";

it("starts on the anchor's left edge when it fits", () => {
    expect(popoverLeft({ left: 100, right: 220 }, 240, 1000)).toEqual({ left: 100, end: false });
});

it("ends on the anchor's right edge when it doesn't, never somewhere in between", () => {
    expect(popoverLeft({ left: 484, right: 612 }, 240, 659)).toEqual({ left: 372, end: true });
});

it("hangs from the right when that keeps it inside its card", () => {
    const control = { left: 1450, right: 1578 };
    expect(popoverLeft(control, 240, 1920, { left: 838, right: 1598 })).toEqual({ left: 1338, end: true });
    // Too wide for the card either way: the left edge, as always.
    expect(popoverLeft({ left: 1450, right: 1470 }, 288, 1920, { left: 1300, right: 1500 })).toEqual({ left: 1450, end: false });
});

it("slides to where it fits when it is too wide for both", () => {
    expect(popoverLeft({ left: 150, right: 200 }, 300, 400)).toEqual({ left: 92, end: true });
});

it("stays on the screen when the anchor is partly off it", () => {
    expect(popoverLeft({ left: -20, right: 60 }, 200, 400)).toEqual({ left: 8, end: false });
    expect(popoverLeft({ left: 350, right: 410 }, 200, 400)).toEqual({ left: 192, end: true });
});
