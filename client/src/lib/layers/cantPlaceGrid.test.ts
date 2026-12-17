import { describe, expect, it } from "vitest";
import { cantPlaceGridReason } from "./cantPlaceGrid";

describe("cantPlaceGridReason", () => {
    it("is that a B-scan takes no grid, or that the last grid is still being saved, whatever is selected", () => {
        expect(cantPlaceGridReason({ is3D: false, saving: false })).toBeNull();
        expect(cantPlaceGridReason({ is3D: true, saving: false })).toBe(
            "An ETDRS grid goes on a fundus or en-face image, not a B-scan.",
        );
        expect(cantPlaceGridReason({ is3D: false, saving: true })).toBe(
            "The grid is still being saved. Try again in a moment",
        );
    });
});
