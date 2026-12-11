import { describe, expect, it } from "vitest";
import { windowLevelForUint16 } from "./uint16Display";

describe("windowLevelForUint16", () => {
    it("maps the central sample range into the 0–1 window", () => {
        const samples = new Uint16Array(1000);
        for (let i = 0; i < samples.length; i++) samples[i] = i * 60;

        const window = windowLevelForUint16(samples);

        // Drop 0.5% at each end so one saturated pixel does not flatten the rest.
        expect(window.min).toBeCloseTo((5 * 60) / 65535);
        expect(window.max).toBeCloseTo((994 * 60) / 65535);
    });

    it("puts a flat mid-gray in the middle and keeps black and white at the ends", () => {
        const mid = windowLevelForUint16(new Uint16Array(10).fill(1000));
        const shown = (1000 / 65535 - mid.min) / (mid.max - mid.min);
        expect(shown).toBeCloseTo(0.5);

        const black = windowLevelForUint16(new Uint16Array(8));
        expect((0 - black.min) / (black.max - black.min)).toBeCloseTo(0);

        const white = windowLevelForUint16(new Uint16Array(8).fill(65535));
        expect(white.max).toBeGreaterThan(white.min);
        expect((1 - white.min) / (white.max - white.min)).toBeCloseTo(1);
    });
});
