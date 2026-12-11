import { describe, expect, it, vi } from "vitest";
import type { ImageGET } from "../../types/openapi_types";
import type { Dimensions } from "$lib/webgl/types";
import type { WebGL } from "$lib/webgl/webgl";
import { ImageLoader } from "./imageLoader";

const dimensions: Dimensions = {
    width: 2,
    height: 2,
    depth: 1,
    width_mm: 1,
    height_mm: 1,
    depth_mm: 1,
};

function loader() {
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
        COLOR_ATTACHMENT0: 0x8ce0,
    };
    return new ImageLoader({ gl } as unknown as WebGL);
}

describe("ImageLoader 16-bit DICOM", () => {
    it("builds one grayscale image from a single 16-bit frame", async () => {
        const images = loader();
        vi.spyOn(images, "decodeDicomVolume").mockResolvedValue({
            volume: new Uint16Array([0, 1, 2, 65535]),
            dimensions,
            meta: {},
        });
        const [image] = await images.loadDicom(
            { modality: "OP" } as unknown as ImageGET,
            "img",
            "img",
        );
        expect(image.grayLevels).toBe(65535);
    });

    it("rejects a 16-bit volume", async () => {
        const images = loader();
        vi.spyOn(images, "decodeDicomVolume").mockResolvedValue({
            volume: new Uint16Array(8),
            dimensions: { ...dimensions, depth: 2 },
            meta: {},
        });
        await expect(
            images.loadDicom(
                { modality: "OP" } as unknown as ImageGET,
                "img",
                "img",
            ),
        ).rejects.toThrow("Only a single 16-bit grayscale frame is supported");
    });
});
