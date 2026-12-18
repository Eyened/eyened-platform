import { describe, expect, it } from "vitest";
import { newPairIndex, startPair } from "./pairs";

const p = { x: 1, y: 2 };

describe("newPairIndex", () => {
    it("is one past the highest point number any image of the registration uses, so a third image's number isn't joined", () => {
        // Fixed and Moving share points 1 and 2; IR alone has point 4.
        const formData = { F: [p, p], M: [p, p], IR: [null, null, null, p] };
        // Point 5, stored at index 4.
        expect(newPairIndex(formData)).toBe(4);
    });

    it("is point 1 in a registration without points", () => {
        expect(newPairIndex({})).toBe(0);
    });
});

describe("startPair", () => {
    it("on a new Moving against a Fixed with points, is the first pair missing its Moving point", () => {
        const fixed = [p, p, p, p, p];
        expect(startPair({ F: fixed }, "F", "M")).toBe(0);
        // Moving already has points 1 and 2 (from an earlier pick): pair 3 is the first missing.
        expect(startPair({ F: fixed, M: [p, p] }, "F", "M")).toBe(2);
    });

    it("is the first pair when none misses its Moving point, and none without pairs", () => {
        expect(startPair({ F: [null, p], M: [null, p] }, "F", "M")).toBe(1);
        expect(startPair({ IR: [p] }, "F", "M")).toBeNull();
    });
});
