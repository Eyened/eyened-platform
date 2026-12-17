import { describe, expect, it } from "vitest";
import { cantPlaceGridReason } from "./cantPlaceGrid";

describe("cantPlaceGridReason", () => {
    it("is only that a B-scan takes no grid, whatever is selected", () => {
        expect(cantPlaceGridReason({ is3D: false })).toBeNull();
        expect(cantPlaceGridReason({ is3D: true })).toBe(
            "An ETDRS grid goes on a fundus or en-face image, not a B-scan.",
        );
    });
});
