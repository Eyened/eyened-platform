import { describe, expect, it, vi } from "vitest";
import type { ImageGET } from "../../types/openapi_types";
import { Image2D } from "./image2D";
import type { Dimensions } from "./types";
import type { WebGL } from "./webgl";

const dimensions: Dimensions = {
    width: 2,
    height: 2,
    depth: 1,
    width_mm: 1,
    height_mm: 1,
    depth_mm: 1,
};

function fakeGl() {
    const gl = {
        createTexture: () => ({}),
        createFramebuffer: () => ({}),
        bindTexture: vi.fn(),
        texStorage2D: vi.fn(),
        texParameteri: vi.fn(),
        texSubImage2D: vi.fn(),
        pixelStorei: vi.fn(),
        deleteTexture: vi.fn(),
        TEXTURE_2D: 0x0de1,
        TEXTURE_MIN_FILTER: 0x2801,
        TEXTURE_MAG_FILTER: 0x2800,
        TEXTURE_WRAP_S: 0x2802,
        TEXTURE_WRAP_T: 0x2803,
        CLAMP_TO_EDGE: 0x812f,
        UNPACK_ALIGNMENT: 0x0cf5,
        COLOR_ATTACHMENT0: 0x8ce0,
    };
    return gl as unknown as WebGL2RenderingContext;
}

function webgl(): WebGL {
    return {
        gl: fakeGl(),
        cfImageProcessing: {
            preprocessAll: async () => ({
                contrastEnhanced: undefined,
                sharpened: undefined,
                clahe: undefined,
                muSigma: undefined,
                hist: undefined,
            }),
        },
    } as unknown as WebGL;
}

describe("Image2D 16-bit grayscale", () => {
    it("stores the samples as R16UI and windows them in 0–1", () => {
        const samples = new Uint16Array([0, 65535, 0, 65535]);
        const image = Image2D.fromPixelData(
            { modality: "OP" } as unknown as ImageGET,
            webgl(),
            "gray16",
            samples,
            dimensions,
            {},
        );
        expect(image.grayLevels).toBe(65535);
        expect(image.displayWindow?.min).toBe(0);
        expect(image.displayWindow?.max).toBe(1);
        expect(image.supportsColorRenderModes).toBe(false);
        // Uploading pulls the integer texture, including the alignment fix.
        expect(image.texture).toBeTruthy();
    });

    it("rejects a 16-bit buffer that is not one sample per pixel", () => {
        expect(() =>
            Image2D.fromPixelData(
                { modality: "OP" } as unknown as ImageGET,
                webgl(),
                "gray16",
                new Uint16Array([1, 2, 3]),
                dimensions,
                {},
            ),
        ).toThrow("16-bit grayscale expects 4 samples, got 3");
    });

    it("builds one 8-bit RGBA copy for blend and reuses it", () => {
        const image = Image2D.fromPixelData(
            { modality: "OP" } as unknown as ImageGET,
            webgl(),
            "gray16",
            new Uint16Array([0, 65535, 32768, 1]),
            dimensions,
            {},
        );
        const first = image.colorTexture();
        expect(image.colorTexture()).toBe(first);
        image.dispose();
    });
});

describe("Image2D 8-bit grayscale", () => {
    it("repeats the single channel into RGBA", async () => {
        const image = Image2D.fromPixelData(
            { modality: "OP" } as unknown as ImageGET,
            webgl(),
            "gray8",
            new Uint8Array([10, 20, 30, 40]),
            dimensions,
            {},
        );
        expect(image.grayLevels).toBeUndefined();
        expect(image.supportsColorRenderModes).toBe(false);
        const rgba = image.pixels_rgba;
        expect(Array.from(rgba.slice(0, 4))).toEqual([10, 10, 10, 255]);
        await Promise.resolve();
    });
});
