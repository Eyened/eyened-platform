import { describe, expect, it } from "vitest";
import {
    deletePair,
    missingMovingAfter,
    newPairIndex,
    startPair,
} from "./pairs";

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

describe("missingMovingAfter", () => {
    it("after a finished pair, is the next pair missing its Moving point, else the first one before it", () => {
        // Pairs 1 and 3 have both points; 2, 4 and 5 miss Moving.
        const formData = { F: [p, p, p, p, p], M: [p, null, p] };
        expect(missingMovingAfter(formData, "F", "M", 2)).toBe(3);
        expect(missingMovingAfter(formData, "F", "M", 0)).toBe(1);
        const lastOnes = { F: [p, p, p], M: [p, null, p] };
        expect(missingMovingAfter(lastOnes, "F", "M", 2)).toBe(1);
    });

    it("is none when every pair has its Moving point", () => {
        expect(
            missingMovingAfter({ F: [p, p], M: [p, p] }, "F", "M", 1),
        ).toBeNull();
    });
});

describe("deletePair", () => {
    const ids = { fixed: "F", moving: "M" };

    it("removes the Moving point and keeps the Fixed point another image has, so that image's pair stays", () => {
        expect(deletePair({ F: [p], M: [p], IR: [p] }, ids, 0)).toEqual({
            F: [p],
            IR: [p],
        });
    });

    it("removes both points when no other image has that number, leaving the other pairs' numbers as they are", () => {
        expect(deletePair({ F: [p, p, p], M: [p, p, p] }, ids, 1)).toEqual({
            F: [p, null, p],
            M: [p, null, p],
        });
    });

    it("removes a Fixed point without a Moving point when no other image has it", () => {
        expect(deletePair({ F: [p, p], M: [p] }, ids, 1)).toEqual({
            F: [p],
            M: [p],
        });
    });

    it("has nothing to remove when Moving is missing and the Fixed point is shared, or nothing is saved", () => {
        expect(
            deletePair({ F: [p, p], M: [p], IR: [null, p] }, ids, 1),
        ).toBeNull();
        expect(deletePair({ F: [p], M: [p] }, ids, 1)).toBeNull();
    });
});
