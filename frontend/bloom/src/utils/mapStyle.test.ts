/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAP_SOURCE } from "./mapStyle.ts";

// The dev server sends no Content-Security-Policy, so a blocked tile host only shows once deployed.
describe("base map", () => {
    it.each(["../../../nginx.conf", "../../../../config/with-tailscale/nginx.conf"])("may be fetched under %s", file => {
        const conf = readFileSync(new URL(file, import.meta.url), "utf8");
        expect(/connect-src ([^;]*);/.exec(conf)?.[1].split(" ")).toContain(new URL(MAP_SOURCE).origin);
    });
});
