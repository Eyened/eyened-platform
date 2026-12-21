import { describe, expect, it } from "vitest";
import { layerSections } from "./layerSections";

const flat = {
    is2D: true,
    hasEtdrsSchema: true,
    hasRegistrationSchema: true,
    blend: false,
    projection: false,
    localizer: false,
    angio: false,
    hide: [],
};

describe("layerSections", () => {
    it("gives a 2D image every section in panel order; a volume or a missing schema drops ETDRS grids and Registration", () => {
        expect(layerSections(flat)).toEqual([
            "segmentations",
            "etdrs",
            "registration",
            "blendSettings",
            "distance",
        ]);
        expect(layerSections({ ...flat, is2D: false })).toEqual([
            "segmentations",
            "distance",
        ]);
        expect(
            layerSections({
                ...flat,
                hasEtdrsSchema: false,
                hasRegistrationSchema: false,
            }),
        ).toEqual(["segmentations", "distance"]);
    });

    it("maps the task's layout.hide panel names onto sections", () => {
        expect(
            layerSections({ ...flat, hide: ["Segmentation", "Registration"] }),
        ).toEqual(["etdrs", "distance"]);
        expect(
            layerSections({ ...flat, hide: ["ETDRS", "Measure", "Form"] }),
        ).toEqual(["segmentations", "registration", "blendSettings"]);
    });

    it("adds En-face projection after Distance lines; layout.hide Segmentation hides it too", () => {
        expect(layerSections({ ...flat, projection: true })).toEqual([
            "segmentations",
            "etdrs",
            "registration",
            "blendSettings",
            "distance",
            "projection",
        ]);
        expect(
            layerSections({
                ...flat,
                projection: true,
                hide: ["Segmentation"],
            }),
        ).toEqual(["etdrs", "registration", "blendSettings", "distance"]);
    });

    it("adds Localizer lines last, which no layout.hide name hides", () => {
        expect(
            layerSections({
                ...flat,
                localizer: true,
                hide: ["Segmentation", "ETDRS", "Registration", "Measure"],
            }),
        ).toEqual(["localizer"]);
    });

    it("adds Angio flow after Localizer lines on a volume; layout.hide Rendering hides it", () => {
        const volume = { ...flat, is2D: false, localizer: true, angio: true };
        expect(layerSections(volume)).toEqual([
            "segmentations",
            "distance",
            "localizer",
            "angio",
        ]);
        expect(layerSections({ ...volume, hide: ["Rendering"] })).toEqual([
            "segmentations",
            "distance",
            "localizer",
        ]);
    });

    it("puts a blend after Registration while there is one, its settings on every 2D image with the registration schema, and hides all three with Registration", () => {
        const input = {
            is2D: true,
            hasEtdrsSchema: false,
            hasRegistrationSchema: true,
            blend: true,
            projection: false,
            localizer: false,
            angio: false,
            hide: [] as string[],
        };
        expect(layerSections(input)).toEqual([
            "segmentations",
            "registration",
            "blend",
            "blendSettings",
            "distance",
        ]);
        expect(layerSections({ ...input, hide: ["Registration"] })).toEqual([
            "segmentations",
            "distance",
        ]);
    });
});
