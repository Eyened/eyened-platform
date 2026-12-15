import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubLocation } from "../../../vitest-fetch";
import type { ImageGET } from "../../types/openapi_types";

const PNG_SERIES_META = {
    images: {
        images: [{ source_id: "1", contents: [{}, {}, {}] }],
    },
};

/** Answer image data with `status`, and its metadata too unless `meta` is given. */
function stubImageData(status: number, meta?: unknown) {
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
            meta && url.includes("meta=true")
                ? Response.json(meta)
                : Response.json({ detail: "refused" }, { status }),
        ),
    );
}

async function load(data_format: string) {
    const { ImageLoader } = await import("./imageLoader");
    return new ImageLoader({} as never).load({
        id: "img-1",
        data_format,
        data_source_id: "1",
    } as unknown as ImageGET);
}

describe("ImageLoader when the server refuses the image", () => {
    beforeEach(() => vi.resetModules());
    afterEach(() => vi.unstubAllGlobals());

    it.each([
        { format: "image/png" },
        { format: "dicom" },
        { format: "mhd" },
        { format: "binary" },
        { format: "binary", meta: {} },
        { format: "png_series" },
        { format: "png_series", meta: PNG_SERIES_META },
    ])(
        "goes to the login page once on a 401 for $format (metadata loaded: $meta)",
        async ({ format, meta }) => {
            const visits = stubLocation("/view?instances=img-1");
            stubImageData(401, meta);

            await expect(load(format)).rejects.toThrow(/401/);

            expect(visits).toEqual([
                "/users/login?next=http%3A%2F%2Flocalhost%2Fview%3Finstances%3Dimg-1",
            ]);
        },
    );

    it.each([{ format: "image/png" }, { format: "binary", meta: {} }])(
        "reports a 403 for $format and stays on the page",
        async ({ format, meta }) => {
            const visits = stubLocation("/view");
            stubImageData(403, meta);

            await expect(load(format)).rejects.toThrow(/403/);

            expect(visits).toEqual([]);
        },
    );
});
