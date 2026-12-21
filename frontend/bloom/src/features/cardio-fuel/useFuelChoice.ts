import { useState } from "react";
import { readBottle, rememberBottle } from "./gel.ts";

/** Gels (null) or sugar water in a bottle of this many ml, remembered. */
export function useFuelChoice() {
    const [bottle, setBottle] = useState<number | null>(() => readBottle());
    return [bottle, (ml: number | null) => { setBottle(ml); rememberBottle(ml); }] as const;
}
