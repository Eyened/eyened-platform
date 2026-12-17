import { describe, expect, it } from "vitest";
import type { Segmentation } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
import { drawBinding } from "./drawBinding";

const ME = 5;

function segmentation(over: Record<string, unknown> = {}): Segmentation {
    return {
        id: 1,
        annotation_type: "grader_segmentation",
        data_representation: "MultiClass",
        creator: { id: ME, name: "Grader 5" },
        feature: {
            name: "AMD grading",
            subfeatures: [
                { index: 1, name: "Drusen" },
                { index: 2, name: "Pigment" },
            ],
        },
        ...over,
    } as unknown as Segmentation;
}

const mine = (s: Segmentation) =>
    s.annotation_type !== "model_segmentation" &&
    (s as { creator: { id: number } }).creator.id === ME;

describe("drawBinding", () => {
    it("names the segmentation when it can be drawn in", () => {
        expect(
            drawBinding({
                viewport: 2,
                segmentation: segmentation(),
                color: null,
                activeIndices: 1,
                method: "brush",
                canEdit: mine,
                creating: null,
            }),
        ).toEqual({
            name: "AMD grading",
            readOnly: false,
            color: null,
            representation: "MultiClass",
            reason: null,
        });
    });

    it.each([
        [
            "another grader's",
            { creator: { id: 9, name: "M. de Vries" } },
            "M. de Vries · AMD grading",
        ],
        [
            "a model's",
            { annotation_type: "model_segmentation" },
            "AI · AMD grading",
        ],
    ])(
        "names the owner of %s segmentation, which is read-only",
        (_, over, name) => {
            expect(
                drawBinding({
                    viewport: 2,
                    segmentation: segmentation(over),
                    color: null,
                    activeIndices: 1,
                    method: "brush",
                    canEdit: mine,
                    creating: null,
                }),
            ).toMatchObject({ name, readOnly: true });
        },
    );

    it("gives a one-class target its colour for the bar's chip; a class mask has none", () => {
        const color = (data_representation: string) =>
            drawBinding({
                viewport: 2,
                segmentation: segmentation({ data_representation }),
                color: "#e5c07b",
                activeIndices: [],
                method: "brush",
                canEdit: mine,
                creating: null,
            }).color;
        expect(color("Binary")).toBe("#e5c07b");
        expect(color("MultiClass")).toBeNull();
    });

    it("gives the reason it can't, in order: none, model, another grader's, Enhance on a non-probability one, no label ticked", () => {
        const reason = (
            s: Segmentation | null,
            method = "brush",
            activeIndices: number[] = [],
        ) =>
            drawBinding({
                viewport: 2,
                segmentation: s,
                color: null,
                activeIndices,
                method: method as never,
                canEdit: mine,
                creating: null,
            }).reason;
        expect(reason(null)).toBe(
            "Viewport 2 has nothing to paint into. Choose one in the list, or press I over a mask",
        );
        const labels = { data_representation: "MultiLabel" };
        // Read-only comes before Enhance and before the missing label.
        for (const method of ["brush", "enhance"]) {
            expect(
                reason(
                    segmentation({
                        ...labels,
                        annotation_type: "model_segmentation",
                    }),
                    method,
                ),
            ).toBe(
                "This model segmentation can't be edited. Duplicate it in the Selected pane to paint on a copy",
            );
            expect(
                reason(
                    segmentation({
                        ...labels,
                        creator: { id: 9, name: "M. de Vries" },
                    }),
                    method,
                ),
            ).toBe(
                "M. de Vries's segmentation can't be edited. Duplicate it in the Selected pane to paint on a copy",
            );
        }
        expect(
            reason(segmentation({ data_representation: "Binary" }), "enhance"),
        ).toBe("Enhance works on probability segmentations only");
        expect(
            reason(
                segmentation({ data_representation: "Probability" }),
                "enhance",
            ),
        ).toBeNull();
        expect(reason(segmentation(labels), "enhance")).toBe(
            "Enhance works on probability segmentations only",
        );
        expect(reason(segmentation(labels))).toBe(
            "No class is chosen. Choose one in Class to paint",
        );
        expect(reason(segmentation(labels), "brush", [2])).toBeNull();
    });

    it("while a create runs names no target and gives that as the reason, before any other", () => {
        const binding = (target: Segmentation | null) =>
            drawBinding({
                viewport: 2,
                segmentation: target,
                color: "#e5c07b",
                activeIndices: 1,
                method: "enhance",
                canEdit: mine,
                creating: "Geographic atrophy",
            });
        for (const target of [
            null,
            segmentation(),
            segmentation({ creator: { id: 9 } }),
        ])
            expect(binding(target)).toEqual({
                name: null,
                readOnly: false,
                color: null,
                representation: null,
                reason: "Geographic atrophy is still being created. Try again in a moment",
            });
    });
});
