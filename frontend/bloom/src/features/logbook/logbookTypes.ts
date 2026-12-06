import { below } from "../../utils/breakpoints.ts";

/** `fromList`: this history entry was added by opening a log from the list (phones), so back returns to the list. */
export type NavState = { selectedLogId?: string; fromList?: boolean; openStart?: boolean; startTemplateId?: string } | null;

/** Whether the list and detail render as separate screens (mobile) or side-by-side (desktop). */
export const SEPARATE_SCREENS = below("md");
