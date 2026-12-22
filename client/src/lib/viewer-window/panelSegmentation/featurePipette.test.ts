import { describe, expect, it, vi } from "vitest";
import {
    applyFeaturePipette,
    shouldHandleFeaturePipetteKey,
} from "./featurePipette";

function setup(isDrawing: boolean) {
    const event = { code: "KeyI", repeat: false, target: null } as never;
    const mainViewerContext = {
        segmentationContext: { isDrawing },
    } as never;
    const viewerContext = { active: true } as never;
    return () =>
        shouldHandleFeaturePipetteKey(event, mainViewerContext, viewerContext);
}

describe("shouldHandleFeaturePipetteKey", () => {
    it("handles I over the focused viewport", () => {
        expect(setup(false)()).toBe(true);
    });

    it("ignores I while a stroke is in progress", () => {
        expect(setup(true)()).toBe(false);
    });
});

describe("applyFeaturePipette on a probability segmentation", () => {
    /** Whether a 1 × 1 segmentation with this stored value and threshold 0.5 is picked. */
    function picks(value: number) {
        const segmentation = {
            id: 1,
            annotation_type: "model_segmentation",
            data_representation: "Probability",
            data_type: "R8",
            threshold: 0.5,
            width: 1,
            height: 1,
            image_projection_matrix: null,
        };
        const item = {
            segmentation,
            isEmptyForSlice: () => false,
            getMask: () => ({ exportData: () => new Uint8Array([value]) }),
        };
        return applyFeaturePipette(
            {
                segmentationContext: {
                    modelSegmentations: [segmentation],
                    graderSegmentations: [],
                    shownSegmentations: { has: () => true },
                    getSegmentationItem: () => item,
                    activateSegmentationItem: vi.fn(),
                },
            } as never,
            {
                index: 0,
                image: { width: 1, height: 1 },
                repaint: vi.fn(),
            } as never,
            1,
            { x: 0.5, y: 0.5 },
        );
    }

    it("picks it only where it is drawn, above the threshold", () => {
        expect(picks(127)).toBe(false);
        expect(picks(128)).toBe(true);
    });
});
