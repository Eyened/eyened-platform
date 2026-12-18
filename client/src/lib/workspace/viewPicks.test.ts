import { describe, expect, it } from "vitest";
import { instance } from "./testUtils";
import { cantPickReason } from "./viewPicks";

const fixed = instance("cf", { laterality: "R" });
const moving = { fixed: "cf", moving: "ir", target: "moving" } as const;

describe("cantPickReason", () => {
    it("lets an image of the same patient's eye go into the selected cell", () => {
        expect(
            cantPickReason("faf", instance("faf"), moving, fixed),
        ).toBeNull();
    });

    it("names the other eye, and the other patient before the eye", () => {
        expect(
            cantPickReason(
                "os",
                instance("os", { laterality: "L" }),
                moving,
                fixed,
            ),
        ).toBe("Other eye");
        expect(
            cantPickReason(
                "p2",
                instance("p2", {
                    laterality: "L",
                    patient: { id: 2, identifier: "P-000502" },
                } as never),
                moving,
                fixed,
            ),
        ).toBe("Other patient");
    });

    it("names the other cell's image", () => {
        expect(cantPickReason("cf", fixed, moving, fixed)).toBe("Fixed");
        expect(
            cantPickReason(
                "ir",
                instance("ir"),
                { ...moving, target: "fixed" },
                fixed,
            ),
        ).toBe("Moving");
    });

    it("refuses an OCT volume, but takes its en-face image", () => {
        const oct = instance("oct", { modality: "OCT", nr_of_frames: 128 });
        expect(cantPickReason("oct", oct, moving, fixed)).toBe("OCT volume");
        expect(cantPickReason("oct_proj", oct, moving, fixed)).toBeNull();
    });
});
