/** What other pages pass when they send you to the logbook. A log itself is opened by its address, `/logbook/:id`. */
export type NavState = { openStart?: boolean; startTemplateId?: string } | null;
