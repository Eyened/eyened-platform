import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));
vi.mock("$lib/data/helpers", () => ({
    getSegmentationData: vi.fn().mockResolvedValue(null),
    getModelSegmentationData: vi.fn().mockResolvedValue(null),
    updateSegmentationData: vi.fn(async () => ({ json: async () => ({}) })),
}));
vi.mock("$lib/webgl/imageEncoder", () => ({
    Base64Serializer: class {
        serialize(data: Uint8Array) {
            return JSON.stringify(Array.from(data));
        }
        async deserialize(text: string) {
            return Uint8Array.from(JSON.parse(text));
        }
    },
}));

import { getSegmentationData, updateSegmentationData } from "$lib/data/helpers";
import { segmentations } from "$lib/data/stores.svelte";
import { LayerSelection } from "$lib/layers/layerSelection.svelte";
import { viewerOf, type ImageKind } from "$lib/viewer/testViewer";
import type { EventName } from "$lib/viewer/viewer-utils";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import { ProbabilityMask } from "$lib/webgl/mask.svelte";
import {
    constructors,
    SegmentationState,
} from "$lib/webgl/segmentationState.svelte";
import type { SegmentMethod } from "$lib/workspace/tools/registry";
import { Workspace } from "$lib/workspace/workspace.svelte";
import { bindDrawTool } from "./bindDrawTool";
import { SegmentationContext } from "./segmentationContext.svelte";

/** A 2D context whose every method is a no-op. */
const fake2d = new Proxy(
    { canvas: {} },
    {
        get: (target, prop) =>
            prop in target ? target[prop as "canvas"] : vi.fn(),
    },
);

function setup(
    method: SegmentMethod,
    editable = true,
    kind: ImageKind = "colour",
) {
    const workspace = new Workspace();
    const viewerContext = viewerOf(kind, { workspace });
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(
        fake2d as never,
    );
    const segmentationContext = new SegmentationContext(
        "inst-1",
        0,
        { viewState: workspace } as never,
        viewerContext.image as never,
        new LayerSelection(),
    );
    const draw = vi.spyOn(segmentationContext, "draw").mockResolvedValue();
    vi.spyOn(segmentationContext, "getCtx").mockReturnValue(fake2d as never);
    workspace.attachViewport(0, {
        zoomPercent: 100,
        zoomBy: vi.fn(),
        reset: vi.fn(),
        layers: {
            viewerContext,
            mainViewerContext: { segmentationContext },
            drawTarget: {
                representation: "Probability",
                reason: editable ? null : "Select a segmentation to draw",
            },
        } as never,
    });
    workspace.arm("segment", method);
    bindDrawTool({
        method,
        viewerContext,
        segmentationContext,
        workspace,
        report: vi.fn(),
    });
    return { workspace, viewerContext, segmentationContext, draw };
}

function send(
    viewerContext: ViewerContext,
    name: EventName,
    event: Record<string, unknown> = {},
    extra: Record<string, unknown> = {},
) {
    viewerContext.forwardEvent(name, {
        event: {
            button: 0,
            key: "",
            code: "",
            repeat: false,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            shiftKey: false,
            preventDefault: () => {},
            ...event,
        },
        viewerContext,
        cursor: { x: 10, y: 10 },
        position: { x: 10, y: 10 },
        modifiers: { shift: false, ctrl: false, alt: false, meta: false },
        ...extra,
    });
}

function stroke(viewerContext: ViewerContext) {
    send(viewerContext, "pointerdown");
    send(viewerContext, "pointermove");
    send(viewerContext, "pointerup");
}

const SPACE = { key: " ", code: "Space" };
const ESC = { key: "Escape", code: "Escape" };

describe("bindDrawTool", () => {
    beforeEach(() => {
        vi.stubGlobal(
            "Path2D",
            class {
                ellipse() {}
                moveTo() {}
                lineTo() {}
            },
        );
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        localStorage.clear();
        segmentations.clear();
    });

    it("writes a Brush stroke only in a viewport that can take it", () => {
        const blocked = setup("brush", false);
        stroke(blocked.viewerContext);
        expect(blocked.draw).not.toHaveBeenCalled();
        const open = setup("brush");
        stroke(open.viewerContext);
        expect(open.draw).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ mode: "paint" }),
            open.viewerContext.index,
        );
    });

    it("Brush reads Paint / Erase at each stroke's start: stroke, X, stroke erases; the right button writes nothing", () => {
        const { workspace, viewerContext, draw } = setup("brush");
        send(viewerContext, "pointerdown", { button: 2 });
        send(viewerContext, "pointerup", { button: 2 });
        expect(draw).not.toHaveBeenCalled();
        stroke(viewerContext);
        workspace.remove = true;
        stroke(viewerContext);
        expect(draw.mock.calls.map((call) => call[1].mode)).toEqual([
            "paint",
            "erase",
        ]);
    });

    it.each(["brush", "polygon"] as const)(
        "Esc drops a %s stroke and keeps the view and the tool; losing focus writes the stroke",
        (method) => {
            const { workspace, viewerContext, draw } = setup(method);
            viewerContext.zoom(10, 10, 3);
            const view = viewerContext.transform;
            send(viewerContext, "pointerdown");
            send(viewerContext, "pointermove");
            send(viewerContext, "keydown", ESC);
            send(viewerContext, "pointerup");
            expect(draw).not.toHaveBeenCalled();
            expect(viewerContext.transform).toEqual(view);
            expect(workspace.armedTool).toBe("segment");
            send(viewerContext, "pointerdown");
            send(viewerContext, "blur");
            expect(draw).toHaveBeenCalledTimes(1);
        },
    );

    it("Esc on an Enhance stroke restores the pre-stroke pixels, leaves no undo or redo step, and saves only when a save went out during it", async () => {
        const realProbability = constructors.Probability;
        vi.useFakeTimers();
        try {
            const { viewerContext, segmentationContext } = setup("enhance");
            const mask = Object.assign(
                Object.create(ProbabilityMask.prototype),
                {
                    planeWidth: 2,
                    planeHeight: 2,
                    data: new Uint8Array([1, 2, 3, 4]),
                    exportData() {
                        return this.data.slice();
                    },
                    importData(data: Uint8Array) {
                        this.data = data.slice();
                    },
                    drawEnhance() {
                        this.data = this.data.map((v: number) => v + 10);
                    },
                    draw() {},
                },
            );
            constructors.Probability = function () {
                return mask;
            } as never;
            const state = new SegmentationState(
                { image_id: "img", width: 2, height: 2, depth: 1 } as never,
                {
                    id: 1,
                    annotation_type: "segmentation",
                    data_representation: "Probability",
                    data_type: "R8",
                    width: 2,
                    height: 2,
                } as never,
                0,
                new Uint8Array([1, 2, 3, 4]),
            );
            segmentations.set(901, { id: 901 } as never);
            segmentationContext.segmentationItem = {
                segmentation: {
                    id: 901,
                    annotation_type: "grader_segmentation",
                    image_projection_matrix: null,
                },
                getSegmentationState: () => state,
                draw: () => state.draw(null as never, {} as never),
                dropStroke: () => state.dropStroke(),
            } as never;
            send(viewerContext, "pointermove");
            send(viewerContext, "pointerdown");
            await vi.advanceTimersByTimeAsync(100);
            expect(Array.from(mask.data)).not.toEqual([1, 2, 3, 4]);
            send(viewerContext, "keydown", ESC);
            await vi.advanceTimersByTimeAsync(100);
            expect(Array.from(mask.data)).toEqual([1, 2, 3, 4]);
            expect(state.canUndo).toBe(false);
            expect(state.canRedo).toBe(false);
            await vi.advanceTimersByTimeAsync(3000);
            expect(updateSegmentationData).not.toHaveBeenCalled();

            // Esc after a finished stroke takes back only its own.
            const enhance = async (end: Parameters<typeof send>) => {
                send(viewerContext, "pointerdown");
                await vi.advanceTimersByTimeAsync(100);
                send(...end);
                await vi.advanceTimersByTimeAsync(100);
            };
            await enhance([viewerContext, "pointerup"]);
            const kept = Array.from(mask.data);
            expect(kept).not.toEqual([1, 2, 3, 4]);
            await enhance([viewerContext, "keydown", ESC]);
            expect(Array.from(mask.data)).toEqual(kept);
            expect(state.canRedo).toBe(false);

            // A finished stroke's save that goes out during the next one holds part of it, so Esc saves again.
            await enhance([viewerContext, "pointerup"]);
            const finished = Array.from(mask.data);
            send(viewerContext, "pointerdown");
            await vi.advanceTimersByTimeAsync(2500);
            const pixelsSent = () => {
                const [, npy] = vi.mocked(updateSegmentationData).mock
                    .lastCall!;
                return Array.from(new Uint8Array(npy as ArrayBuffer).slice(-4));
            };
            expect(pixelsSent()).not.toEqual(finished);
            send(viewerContext, "keydown", ESC);
            await vi.advanceTimersByTimeAsync(2500);
            expect(pixelsSent()).toEqual(finished);
        } finally {
            constructors.Probability = realProbability;
            vi.useRealTimers();
        }
    });

    it.each([
        [
            "with a segmentation",
            { data: new Uint8Array([5, 6, 7, 8]) },
            [5, 6, 7, 8],
        ],
        ["without one", null, [0, 0, 0, 0]],
    ])(
        "Esc on an Enhance stroke begun while a slice %s loads restores the loaded pixels",
        async (_, reply, pixels) => {
            const realProbability = constructors.Probability;
            vi.useFakeTimers();
            try {
                const { viewerContext, segmentationContext } = setup("enhance");
                const mask = Object.assign(
                    Object.create(ProbabilityMask.prototype),
                    {
                        planeWidth: 2,
                        planeHeight: 2,
                        data: new Uint8Array([0, 0, 0, 0]),
                        exportData() {
                            return this.data.slice();
                        },
                        importData(data: Uint8Array) {
                            this.data = data.slice();
                        },
                        drawEnhance() {
                            this.data = this.data.map((v: number) => v + 10);
                        },
                        draw() {},
                    },
                );
                constructors.Probability = function () {
                    return mask;
                } as never;
                let release!: (value: unknown) => void;
                vi.mocked(getSegmentationData).mockReturnValueOnce(
                    new Promise((resolve) => {
                        release = resolve;
                    }) as never,
                );
                const state = new SegmentationState(
                    { image_id: "img", width: 2, height: 2, depth: 1 } as never,
                    {
                        id: 1,
                        annotation_type: "segmentation",
                        data_representation: "Probability",
                        data_type: "R8",
                        width: 2,
                        height: 2,
                    } as never,
                    0,
                );
                segmentations.set(901, { id: 901 } as never);
                segmentationContext.segmentationItem = {
                    segmentation: {
                        id: 901,
                        annotation_type: "grader_segmentation",
                        image_projection_matrix: null,
                    },
                    getSegmentationState: () => state,
                    draw: () => state.draw(null as never, {} as never),
                    dropStroke: () => state.dropStroke(),
                } as never;
                send(viewerContext, "pointermove");
                send(viewerContext, "pointerdown");
                await vi.advanceTimersByTimeAsync(100);
                release(reply);
                await vi.advanceTimersByTimeAsync(100);
                expect(Array.from(mask.data)).not.toEqual(pixels);
                send(viewerContext, "keydown", ESC);
                await vi.advanceTimersByTimeAsync(100);
                expect(Array.from(mask.data)).toEqual(pixels);
            } finally {
                constructors.Probability = realProbability;
                vi.useRealTimers();
            }
        },
    );

    it("holding Space paints only while the pointer is over the viewport", () => {
        const { viewerContext, draw } = setup("brush");
        send(viewerContext, "pointermove");
        viewerContext.active = false;
        send(viewerContext, "keydown", SPACE);
        send(viewerContext, "keyup", SPACE);
        expect(draw).not.toHaveBeenCalled();
        viewerContext.active = true;
        send(viewerContext, "keydown", SPACE);
        send(viewerContext, "pointermove");
        send(viewerContext, "keyup", SPACE);
        expect(draw).toHaveBeenCalledTimes(1);
    });

    it("the wheel steps B-scans with Brush armed, but not during a stroke", () => {
        const { viewerContext } = setup("brush", true, "bscan");
        const wheel = () =>
            send(
                viewerContext,
                "wheel",
                {},
                {
                    wheel: { zoomIntent: false, primaryDeltaPx: 100 },
                },
            );
        wheel();
        expect(viewerContext.index).toBe(65);
        send(viewerContext, "pointerdown");
        wheel();
        send(viewerContext, "pointerup");
        expect(viewerContext.index).toBe(65);
        wheel();
        expect(viewerContext.index).toBe(66);
    });

    it("a digit picks the render preset with Brush armed and leaves the brush size", () => {
        const { viewerContext, workspace } = setup("brush");
        send(viewerContext, "keydown", { key: "2", code: "Digit2" });
        expect(viewerContext.renderMode).toBe("Contrast enhanced");
        expect(workspace.paint.size2D).toBe(4);
    });
});
