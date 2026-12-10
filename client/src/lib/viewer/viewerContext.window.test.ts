import { describe, expect, it, vi } from "vitest";
import { Matrix } from "$lib/matrix";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import type { ViewerWindowContext } from "../viewer-window/viewerWindowContext.svelte";

vi.mock("$lib/webgl/imageRenderer", () => ({
    BaseImageRenderer: class {
        constructor(_image: AbstractImage) {}
    },
}));

const { ViewerContext } = await import("./viewerContext.svelte");

function image(model: string, displayWindow?: { min: number; max: number }) {
    return {
        image_id: "oct",
        webgl: { shaders: {} },
        instance: { device: { model }, cf_roi: undefined },
        is3D: true,
        depth: 1,
        width: 4,
        height: 4,
        orientation: "enface",
        resolution: { x: 1, y: 1, z: 1 },
        transform: Matrix.identity,
        displayWindow,
    } as unknown as AbstractImage;
}

describe("ViewerContext window", () => {
    it("uses the image window, then the Topcon OCT range", () => {
        const viewer = new ViewerContext(
            image("3D OCT-1000", { min: 0, max: 1 }),
            { registration: {} } as ViewerWindowContext,
        );
        expect(viewer.windowLevel).toEqual({ min: 30 / 255, max: 225 / 255 });
    });

    it("falls back to the full 0–1 range", () => {
        const viewer = new ViewerContext(
            { ...image("other"), is3D: false } as AbstractImage,
            { registration: {} } as ViewerWindowContext,
        );
        expect(viewer.windowLevel).toEqual({ min: 0, max: 1 });
    });
});
