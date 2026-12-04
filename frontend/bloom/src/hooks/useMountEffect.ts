import { useEffect, type EffectCallback } from "react";

/**
 * Runs once after the first render, like `useEffect(fn, [])`, for one-shot work such as moving
 * focus into a freshly added card. Reads the props of the first render on purpose; use a normal
 * `useEffect` with dependencies when the effect should follow later changes.
 */
export function useMountEffect(effect: EffectCallback) {
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(effect, []);
}
