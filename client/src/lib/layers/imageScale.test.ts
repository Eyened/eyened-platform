import { describe, expect, it } from "vitest";
import { AI_GRID } from "./gridLayers.svelte";
import { scaleOf, type ScaleGrid } from "./imageScale";

const NONE = { x: -1, y: -1 };
const STORED = { x: 11.2, y: 11.2 };
// Fraction 1, so fovea to disc edge is 3 mm: 100 px gives 30 µm/px, 200 px 15, 300 px 10.
const grid = (key: ScaleGrid["key"], px: number | null): ScaleGrid => ({
    key,
    fovea: { x: 0, y: 0 },
    discEdge: px === null ? null : { x: px, y: 0 },
});
const GRIDS = [
    grid(1, 100),
    grid(2, 200),
    grid(AI_GRID, 300),
    grid(3, null),
    grid(4, 0),
];
const scale = (over: Partial<Parameters<typeof scaleOf>[0]>) =>
    scaleOf({
        stored: NONE,
        grids: GRIDS,
        pick: undefined,
        fraction: 1,
        ...over,
    });
const value = (s: ReturnType<typeof scaleOf>) => s && [s.x, s.source];

describe("scaleOf", () => {
    it("takes the stored resolution, else none: a grid gives the scale only when it is picked", () => {
        expect(value(scale({ stored: STORED }))).toEqual([11.2, "stored"]);
        expect(scale({ grids: [grid(2, 200)] })).toBeNull();
        expect(value(scale({ pick: { kind: "grid", key: 2 } }))).toEqual([
            15,
            "from grid 2",
        ]);
        expect(value(scale({ pick: { kind: "grid", key: AI_GRID } }))).toEqual([
            10,
            "AI grid",
        ]);
    });

    it("a picked grid missing a point, with both points on one spot or deleted gives no scale, not the stored resolution", () => {
        for (const key of [3, 4, 99])
            expect(
                scale({ stored: STORED, pick: { kind: "grid", key } }),
            ).toBeNull();
    });

    it("a pick overrides the stored resolution", () => {
        expect(
            value(scale({ stored: STORED, pick: { kind: "grid", key: 2 } })),
        ).toEqual([15, "from grid 2"]);
        expect(
            scale({ stored: STORED, pick: { kind: "typed", x: 9.84, y: 9.7 } }),
        ).toMatchObject({ x: 9.84, y: 9.7, source: "typed" });
    });
});
