/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const src = new URL("../../", import.meta.url);

it("never opens the browser's own date or time dialog: DatePicker and TimePicker do that", () => {
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".tsx"));
    expect(files.length).toBeGreaterThan(100);
    const offenders = files.filter(f => /<input\b[^>]*\btype="(date|time|datetime-local|month|week)"/.test(readFileSync(new URL(f.replaceAll("\\", "/"), src), "utf8")));
    expect(offenders).toEqual([]);
});
