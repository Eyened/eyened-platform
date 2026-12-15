import { expect, it, vi } from "vitest";
import type { RenderTarget } from "$lib/webgl/types";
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
