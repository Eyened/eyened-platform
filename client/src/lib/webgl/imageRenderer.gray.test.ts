import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AbstractImage } from "./abstractImage";
import type { RenderTarget } from "./types";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";

const passes: { source: string; uniforms: Record<string, unknown> }[] = [];

vi.mock("./FragmentShaderProgram", () => ({
    TextureShaderProgram: class {
        constructor(
            _webgl: unknown,
            readonly source: string,
        ) {}
        pass(_target: RenderTarget, uniforms: Record<string, unknown>) {
            passes.push({ source: this.source, uniforms });
        }
    },
}));

const { BaseImageRenderer } = await import("./imageRenderer");

describe("BaseImageRenderer grayscale", () => {
    beforeEach(() => {
        passes.length = 0;
    });

    it("draws an R16UI image with the integer shader and skips CLAHE", () => {
        const texture = {};
        const image = {
            webgl: {},
            grayLevels: 65535,
            texture,
            is3D: false,
            supportsColorRenderModes: false,
            width: 2,
            height: 2,
            depth: 1,
        } as unknown as AbstractImage;
        const renderer = new BaseImageRenderer(image);
        const viewer = {
            image,
            renderMode: "CLAHE",
            index: 0,
            windowLevel: { min: 0.1, max: 0.9 },
            webglTransform: { asUniform: [1, 0, 0, 0, 1, 0] },
        } as unknown as ViewerContext;

        renderer.renderImage(viewer, {} as RenderTarget);

        expect(passes).toHaveLength(1);
        expect(passes[0]?.source).toContain("usampler2D");
        expect(passes[0]?.uniforms.u_image).toBe(texture);
        expect(passes[0]?.uniforms.u_gray_levels).toBe(65535);
        expect(passes[0]?.uniforms.u_window_level).toEqual([0.1, 0.9]);
    });
});
