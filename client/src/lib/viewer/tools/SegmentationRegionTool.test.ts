import { expect, it, vi } from "vitest";
import { LayerSelection } from "$lib/layers/layerSelection.svelte";
import type { ImageBox } from "$lib/viewer-window/panelSegmentation/segmentationRegion";
import type { RenderTarget } from "$lib/webgl/types";
import { Workspace } from "$lib/workspace/workspace.svelte";
import { viewerOf } from "../testViewer";
import { SegmentationRegionTool } from "./SegmentationRegionTool";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));

it("draws the region box in a dark halo, 1 px on each side of its 2 px line", () => {
    const viewer = viewerOf("grey");
    const widths: number[] = [];
    const ctx = {
        save: () => {},
        restore: () => {},
        getLineDash: () => [],
        setLineDash: () => {},
        lineWidth: 0,
        strokeStyle: "",
        strokeRect: () => widths.push(ctx.lineWidth),
    };
    viewer.context2D = ctx as unknown as CanvasRenderingContext2D;
    const tool = new SegmentationRegionTool(viewer, {} as never);
    tool.draftBox = { x0: 10, y0: 10, x1: 50, y1: 50 } as never;
    tool.repaint(viewer, {} as RenderTarget);
    expect(widths).toEqual([4, 2]);
});

/** A waiting region box in the selected viewport, with Brush armed and an object selected. */
function waitingBox() {
    const workspace = new Workspace();
    const viewer = viewerOf("colour", { workspace });
    const segmentationContext: {
        regionToolActive: boolean;
        createDialog: { box?: ImageBox } | null;
    } = { regionToolActive: true, createDialog: null };
    const selection = new LayerSelection();
    selection.select({ kind: "aiGrid" });
    workspace.attachViewport(0, {
        zoomPercent: 100,
        zoomBy: vi.fn(),
        reset: vi.fn(),
        layers: {
            viewerContext: viewer,
            mainViewerContext: { segmentationContext },
            selection,
            drawTarget: { reason: null },
        } as never,
    });
    workspace.armedTool = "segment";
    const tool = new SegmentationRegionTool(
        viewer,
        segmentationContext as never,
    );
    viewer.addOverlay(tool);
    /** `scale` is the image pixels per screen pixel, so a test sees which of the two a limit is in. */
    const send = (
        name: "pointerdown" | "pointermove" | "pointerup" | "keydown",
        x: number,
        y = x,
        scale = 10,
    ) =>
        viewer.forwardEvent(name, {
            event: {
                button: 0,
                key: name === "keydown" ? "Escape" : "",
                preventDefault: () => {},
            },
            viewerContext: viewer,
            cursor: { x, y },
            position: { x: x * scale, y: y * scale },
            modifiers: { shift: false, ctrl: false, alt: false, meta: false },
        } as never);
    return { workspace, segmentationContext, selection, tool, send };
}

it("a drag draws the box and opens the dialog with it", () => {
    const { segmentationContext, send } = waitingBox();
    send("pointerdown", 10, 20);
    send("pointermove", 30, 50);
    send("pointerup", 30, 50);
    expect(segmentationContext).toEqual({
        regionToolActive: false,
        createDialog: { box: { x0: 100, y0: 200, x1: 300, y1: 500 } },
    });
});

it("a press that moves 3 screen px sets a corner; the box then follows the pointer, and the next click sets the opposite corner", () => {
    const { segmentationContext, tool, send } = waitingBox();
    send("pointerdown", 50);
    send("pointerup", 53, 50);
    expect(segmentationContext).toEqual({
        regionToolActive: true,
        createDialog: null,
    });
    send("pointermove", 20, 30);
    expect(tool.draftBox).toEqual({ x0: 200, y0: 300, x1: 500, y1: 500 });
    send("pointerdown", 20, 30);
    send("pointerup", 20, 30);
    expect(segmentationContext).toEqual({
        regionToolActive: false,
        createDialog: { box: { x0: 200, y0: 300, x1: 500, y1: 500 } },
    });
});

it("a press that moves 4 screen px is a drag", () => {
    const { segmentationContext, send } = waitingBox();
    send("pointerdown", 0);
    send("pointerup", 3.2, 2.4);
    expect(segmentationContext.createDialog).toEqual({
        box: { x0: 0, y0: 0, x1: 32, y1: 24 },
    });
});

it("a finished box under 2 image px is ignored, and the box keeps waiting", () => {
    const { segmentationContext, tool, send } = waitingBox();
    // Zoomed in: 10 screen px are 1 image px.
    const click = (at: number) => {
        send("pointerdown", at, at, 0.1);
        send("pointerup", at, at, 0.1);
    };
    click(50);
    click(60);
    expect(segmentationContext).toEqual({
        regionToolActive: true,
        createDialog: null,
    });
    expect(tool.draftBox).toBeUndefined();
});

it("Esc cancels a waiting region box, also mid-drag and between its clicks, before it puts the tool away or deselects", () => {
    for (const midway of ["drag", "clicks"]) {
        const { workspace, segmentationContext, selection, tool, send } =
            waitingBox();
        send("pointerdown", 10);
        if (midway === "clicks") send("pointerup", 10);
        send("keydown", 60);
        if (midway === "drag") send("pointerup", 60);
        expect(segmentationContext).toEqual({
            regionToolActive: false,
            createDialog: null,
        });
        expect(tool.draftBox).toBeUndefined();
        expect(selection.value).not.toBeNull();
        expect(workspace.armedTool).toBe("segment");
    }
});

it("selecting the registration view's other image cancels a waiting region box", () => {
    const { workspace, segmentationContext } = waitingBox();
    workspace.openRegistrationView(20, "a", "b");
    segmentationContext.regionToolActive = true;
    workspace.setViewTarget("moving");
    expect(segmentationContext.regionToolActive).toBe(false);
});

it("arming any tool, the armed one too, or selecting another viewport cancels a waiting region box", () => {
    for (const act of [
        (ws: Workspace) => ws.arm("zoom"),
        (ws: Workspace) => ws.arm("segment"),
        (ws: Workspace) => ws.select(1),
    ]) {
        const { workspace, segmentationContext } = waitingBox();
        workspace.select(0);
        expect(segmentationContext.regionToolActive).toBe(true);
        act(workspace);
        expect(segmentationContext.regionToolActive).toBe(false);
    }
});
