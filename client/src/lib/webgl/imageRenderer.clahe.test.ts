import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import type { AngioDisplayMode } from "$lib/viewer/angioDisplayMode";
import type { RenderTarget } from "./types";

const passes = vi.hoisted(
    () => [] as { shader: string; uniforms: Record<string, unknown> }[],
);

vi.mock("./FragmentShaderProgram", () => ({
    TextureShaderProgram: class {
        constructor(
            _webgl: unknown,
            private readonly source: string,
        ) {}
        pass(_target: unknown, uniforms: Record<string, unknown>) {
            passes.push({ shader: this.source, uniforms: { ...uniforms } });
        }
    },
}));
vi.mock("./glsl/fs_render_image2D.frag", () => ({ default: "2D" }));
vi.mock("./glsl/fs_render_luminance.frag", () => ({ default: "luminance" }));
vi.mock("./glsl/fs_render_image3D.frag", () => ({ default: "3D" }));
vi.mock("./glsl/fs_render_slice_array.frag", () => ({
    default: "slice array",
}));

const { BaseImageRenderer } = await import("./imageRenderer");
const { ImageSliceStack } = await import("./imageSliceStack");

const CLAHE_TEXTURE = { name: "clahe" };

function volume(claheReady: boolean, sliceStack = false) {
    const fields = {
        webgl: {},
        is3D: true,
        hasFlow: true,
        texture: { name: "volume" },
        flowTexture: { name: "flow" },
        width: 4,
        height: 5,
        depth: 6,
        supportsColorRenderModes: false,
        getClaheSliceTexture: vi.fn(async () => undefined),
        getClaheSliceTextureSync: () =>
            claheReady ? { texture: CLAHE_TEXTURE } : undefined,
    };
    return sliceStack
        ? Object.create(
              ImageSliceStack.prototype,
              Object.getOwnPropertyDescriptors(fields),
          )
        : fields;
}

function render(image: object, angioDisplayMode: AngioDisplayMode) {
    const viewerContext = {
        image,
        index: 2,
        renderMode: "CLAHE",
        angioDisplayMode,
        windowLevel: { min: 0, max: 255 },
        webglTransform: { asUniform: [1] },
    } as unknown as ViewerContext;
    new BaseImageRenderer(image as never).renderImage(
        viewerContext,
        {} as RenderTarget,
    );
    return passes[0];
}

describe("BaseImageRenderer with CLAHE selected", () => {
    beforeEach(() => {
        passes.length = 0;
    });

    it("draws the CLAHE slice in structural mode", () => {
        const pass = render(volume(true), "structural");
        expect(pass.shader).toBe("2D");
        expect(pass.uniforms.u_image).toBe(CLAHE_TEXTURE);
    });

    it("ignores CLAHE in flow and overlay modes so the flow shader runs", () => {
        expect(render(volume(true), "flow").shader).toBe("3D");
        passes.length = 0;
        expect(render(volume(true, true), "overlay").shader).toBe(
            "slice array",
        );
    });

    it("draws the plain volume and requests CLAHE while the slice is not ready", () => {
        const image = volume(false);
        const pass = render(image, "structural");
        expect(pass.shader).toBe("3D");
        expect(pass.uniforms.u_image).toEqual({ name: "volume" });
        expect(image.getClaheSliceTexture).toHaveBeenCalledWith(2);
    });
});
