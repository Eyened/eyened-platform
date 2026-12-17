import { expect, it, vi } from "vitest";
import { LayerSelection } from "$lib/layers/layerSelection.svelte";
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

it("Esc cancels a waiting region box, also mid-drag, before it deselects or puts the tool away", () => {
    const workspace = new Workspace();
    const viewer = viewerOf("colour", { workspace });
    const segmentationContext = {
        regionToolActive: true,
        createDialog: null,
    };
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
    workspace.arm("segment");
    viewer.addOverlay(
        new SegmentationRegionTool(viewer, segmentationContext as never),
    );
    const send = (name: "pointerdown" | "pointerup" | "keydown", at: number) =>
        viewer.forwardEvent(name, {
            event: { button: 0, key: name === "keydown" ? "Escape" : "" },
            viewerContext: viewer,
            cursor: { x: at, y: at },
            position: { x: at, y: at },
            modifiers: { shift: false, ctrl: false, alt: false, meta: false },
        } as never);
    send("pointerdown", 10);
    send("keydown", 60);
    send("pointerup", 60);
    expect(segmentationContext).toEqual({
        regionToolActive: false,
        createDialog: null,
    });
    expect(selection.value).not.toBeNull();
    expect(workspace.armedTool).toBe("segment");
});
