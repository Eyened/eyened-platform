import { describe, expect, it } from "vitest";
import type { SegmentationGET } from "../../../types/openapi_types";
import { LayerSelection } from "$lib/layers/layerSelection.svelte";
import { SegmentationContext } from "./segmentationContext.svelte";
import { Workspace } from "$lib/workspace/workspace.svelte";

const ME = 5;

function context(viewerWindowContext: unknown = {}) {
    const image = {
        getOrCreateSegmentationItem: (segmentation: unknown) => ({
            segmentation,
        }),
    };
    return new SegmentationContext(
        "inst-1",
        0,
        viewerWindowContext as never,
        image as never,
        new LayerSelection(),
    );
}

/** The context of a workspace's selected viewport. */
function selectedIn(workspace: Workspace) {
    const ctx = context({ viewState: workspace });
    workspace.attachViewport(0, {
        layers: {
            mainViewerContext: { segmentationContext: ctx },
            drawTarget: { name: null },
        },
    } as never);
    return ctx;
}

describe("SegmentationContext groups", () => {
    it("opens AI and the grader's own group, keeps colleagues closed, and toggles each", () => {
        const ctx = context();
        expect(ctx.isGroupOpen("ai", ME)).toBe(true);
        expect(ctx.isGroupOpen(String(ME), ME)).toBe(true);
        expect(ctx.isGroupOpen("9", ME)).toBe(false);
        ctx.toggleGroup("9", ME);
        ctx.toggleGroup("ai", ME);
        expect(ctx.isGroupOpen("9", ME)).toBe(true);
        expect(ctx.isGroupOpen("ai", ME)).toBe(false);
    });

    it("a new segmentation opens its creator's group and closes the others", () => {
        const ctx = context();
        ctx.toggleGroup("9", ME);
        ctx.activateForDrawing(
            {
                id: 3,
                annotation_type: "grader_segmentation",
                data_representation: "DualBitMask",
            } as SegmentationGET,
            ME,
        );
        expect(ctx.isGroupOpen(String(ME), ME)).toBe(true);
        expect(ctx.isGroupOpen("9", ME)).toBe(false);
        expect(ctx.isGroupOpen("ai", ME)).toBe(false);
    });
});

describe("SegmentationContext draw toggles", () => {
    it("choosing another current segmentation turns Questionable and Dilate / Erode off", () => {
        const workspace = new Workspace();
        const ctx = selectedIn(workspace);
        workspace.questionable = true;
        workspace.dilateErode = true;
        ctx.activateSegmentationItem({
            segmentation: {
                id: 3,
                annotation_type: "grader_segmentation",
                data_representation: "Binary",
            },
        } as never);
        expect([workspace.questionable, workspace.dilateErode]).toEqual([
            false,
            false,
        ]);
    });
});

describe("SegmentationContext's class to paint", () => {
    it.each([
        ["MultiClass", 1],
        ["MultiLabel", [1]],
        ["Binary", []],
    ])("starts on the first for %s, picked or created", (rep, first) => {
        const segmentation = {
            id: 3,
            annotation_type: "grader_segmentation",
            data_representation: rep,
        } as SegmentationGET;
        const picked = context();
        picked.activateSegmentationItem({ segmentation } as never);
        expect(picked.activeIndices).toEqual(first);
        const created = context();
        created.activateForDrawing(segmentation, ME);
        expect(created.activeIndices).toEqual(first);
    });
});

describe("SegmentationContext and Segment's method", () => {
    const segmentation = (data_representation: string) =>
        ({
            id: 3,
            annotation_type: "grader_segmentation",
            data_representation,
        }) as SegmentationGET;

    it.each([
        [
            "picking",
            (ctx: SegmentationContext, representation: string) =>
                ctx.activateSegmentationItem({
                    segmentation: segmentation(representation),
                } as never),
        ],
        [
            "creating",
            (ctx: SegmentationContext, representation: string) =>
                ctx.activateForDrawing(segmentation(representation), ME),
        ],
    ])(
        "%s a segmentation turns Enhance into Brush unless it is a probability one, and leaves Polygon and the armed tool",
        (_, target) => {
            const workspace = new Workspace();
            const ctx = selectedIn(workspace);
            workspace.arm("segment");
            workspace.method = "enhance";
            target(ctx, "Probability");
            expect(workspace.method).toBe("enhance");
            target(ctx, "Binary");
            expect(workspace.method).toBe("brush");
            workspace.method = "polygon";
            target(ctx, "Binary");
            expect(workspace.method).toBe("polygon");
            expect(workspace.armedTool).toBe("segment");
        },
    );
});
