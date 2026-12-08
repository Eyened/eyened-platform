import { describe, expect, it, vi } from "vitest";
import type { RenderTarget } from "$lib/webgl/types";
import type { ViewerContext } from "../viewerContext.svelte";
import { MagnifierCopy } from "./magnifierOverlays";

describe("MagnifierCopy", () => {
    it("at 200 % copies the picture onto the viewer's CSS size, not the canvas's device size", () => {
        const drawImage = vi.fn();
        const viewerContext = {
            context2D: {
                save: vi.fn(),
                restore: vi.fn(),
                drawImage,
                globalCompositeOperation: "",
            },
            canvas2D: { width: 400, height: 300 },
            viewerSize: { width: 200, height: 150 },
            dpr: 2,
            image: { webgl: { gl: { canvas: { height: 1000 } } } },
        } as unknown as ViewerContext;
        new MagnifierCopy().repaint(viewerContext, {
            left: 10,
            bottom: 20,
            width: 400,
            height: 300,
        } as RenderTarget);
        expect(drawImage.mock.calls[0].slice(-2)).toEqual([200, 150]);
    });
});
