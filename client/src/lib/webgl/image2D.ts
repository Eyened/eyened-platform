import type { RenderMode } from "$lib/viewer/viewer-utils";
import type { ImageGET } from "../../types/openapi_types";
import { AbstractImage } from "./abstractImage";
import { TextureData } from "./texture";
import type { Dimensions } from "./types";
import type { WebGL } from "./webgl";
import { windowLevelForUint16 } from "./uint16Display";

// Define metadata interface
interface ImageMetadata {
    [key: string]: unknown;
}

export class Image2D extends AbstractImage {
    is3D = false;
    is2D = true;
    contrastEnhanced!: TextureData;
    sharpened!: TextureData;
    CLAHE!: TextureData;
    standardizedMuSigma!: TextureData;
    standardizedHistogram!: TextureData;

    constructor(
        instance: ImageGET,
        webgl: WebGL,
        image_id: string,
        readonly textureData: TextureData,
        dimensions: Dimensions,
        meta: ImageMetadata,
    ) {
        super(instance, webgl, image_id, dimensions, meta);
    }

    get texture(): WebGLTexture {
        return this.textureData.texture;
    }

    private async initialize() {
        const { cfImageProcessing } = this.webgl;
        const { contrastEnhanced, sharpened, clahe, muSigma, hist } =
            await cfImageProcessing.preprocessAll(this);
        this.contrastEnhanced = contrastEnhanced;
        this.sharpened = sharpened;
        this.CLAHE = clahe || this.textureData;
        this.standardizedMuSigma = muSigma;
        this.standardizedHistogram = hist;
    }

    static fromBitmap(
        instance: ImageGET,
        webgl: WebGL,
        image_id: string,
        bitmap: ImageBitmap,
        dimensions: Dimensions,
        meta: any,
    ) {
        const texture = initTexture(webgl.gl, bitmap);
        const result = new Image2D(
            instance,
            webgl,
            image_id,
            texture,
            dimensions,
            meta,
        );
        result.supportsColorRenderModes = true;
        result.initialize();
        return result;
    }

    /**
     * Create an Image2D from a pixel data array.
     * @param instance
     * @param webgl
     * @param image_id
     * @param pixelData Can be 1, 2, 3, or 4 channels. 1D array of length width * height * num_channels.
     * A `Uint16Array` is one 16-bit channel, stored as R16UI.
     * `Uint8Array` data is stored as RGBA. One channel is repeated to gray.
     * @param dimensions
     * @param meta
     * @returns
     */
    static fromPixelData(
        instance: ImageGET,
        webgl: WebGL,
        image_id: string,
        pixelData: Uint8Array | Uint16Array,
        dimensions: Dimensions,
        meta: any,
    ) {
        if (pixelData instanceof Uint16Array) {
            return Image2D.fromGrayChannel(
                instance,
                webgl,
                image_id,
                pixelData,
                dimensions,
                meta,
            );
        }

        const texture = new TextureData(
            webgl.gl,
            dimensions.width,
            dimensions.height,
            "RGBA",
        );

        let data;
        const source_num_channels =
            pixelData.length / (dimensions.width * dimensions.height);
        if (source_num_channels === 4) {
            data = pixelData;
        } else if (
            source_num_channels === 1 ||
            source_num_channels === 2 ||
            source_num_channels === 3
        ) {
            data = new Uint8Array(dimensions.width * dimensions.height * 4);

            for (let i = 0; i < dimensions.width * dimensions.height; i++) {
                if (source_num_channels === 1) {
                    data[4 * i] =
                        data[4 * i + 1] =
                        data[4 * i + 2] =
                            pixelData[i];
                } else {
                    for (let c = 0; c < source_num_channels; c++) {
                        data[4 * i + c] =
                            pixelData[source_num_channels * i + c];
                    }
                }
                data[4 * i + 3] = 255;
            }
        } else {
            throw new Error(
                `Unsupported number of channels: ${source_num_channels}`,
            );
        }

        texture.uploadData(data);

        const result = new Image2D(
            instance,
            webgl,
            image_id,
            texture,
            dimensions,
            meta,
        );
        result.supportsColorRenderModes = source_num_channels !== 1;
        result.initialize();
        return result;
    }

    /** One 16-bit gray channel, kept as R16UI. RGBA preprocessing samples color. */
    private static fromGrayChannel(
        instance: ImageGET,
        webgl: WebGL,
        image_id: string,
        pixelData: Uint16Array,
        dimensions: Dimensions,
        meta: ImageMetadata,
    ) {
        const expected = dimensions.width * dimensions.height;
        if (pixelData.length !== expected) {
            throw new Error(
                `16-bit grayscale expects ${expected} samples, got ${pixelData.length}`,
            );
        }
        const texture = new TextureData(
            webgl.gl,
            dimensions.width,
            dimensions.height,
            "R16UI",
        );
        texture.uploadData(pixelData);
        const result = new Image2D(
            instance,
            webgl,
            image_id,
            texture,
            dimensions,
            meta,
        );
        result.grayLevels = 65535;
        result.displayWindow = windowLevelForUint16(pixelData);
        return result;
    }

    private colorCopy?: TextureData;

    /**
     * RGBA8 copy of an R16UI image. Blend samples `sampler2D`, which cannot
     * read an integer texture. The single-image view still uses R16UI.
     */
    colorTexture(): WebGLTexture {
        if (!this.colorCopy) {
            const samples = this.textureData.data as Uint16Array;
            const rgba = new Uint8Array(samples.length * 4);
            for (let i = 0; i < samples.length; i++) {
                const v = Math.round((samples[i] * 255) / 65535);
                const o = i * 4;
                rgba[o] = rgba[o + 1] = rgba[o + 2] = v;
                rgba[o + 3] = 255;
            }
            this.colorCopy = new TextureData(
                this.webgl.gl,
                this.width,
                this.height,
                "RGBA",
            );
            this.colorCopy.uploadData(rgba);
        }
        return this.colorCopy.texture;
    }

    get pixels_rgba() {
        return this.textureData.data;
    }

    selectTexture(renderMode: RenderMode) {
        const textureMap = {
            "Contrast enhanced": this.contrastEnhanced?.texture,
            "Color balanced": this.standardizedMuSigma?.texture,
            CLAHE: this.CLAHE?.texture || this.texture,
            Sharpened: this.sharpened?.texture,
            "Histogram matched": this.standardizedHistogram?.texture,
            Original: this.texture,
        };

        return textureMap[renderMode] || this.texture;
    }

    dispose(): void {
        // Call parent dispose to clean up segmentations
        super.dispose();

        // Dispose all texture data
        this.textureData?.dispose();
        this.contrastEnhanced?.dispose();
        this.sharpened?.dispose();
        if (this.CLAHE && this.CLAHE !== this.textureData) {
            this.CLAHE.dispose();
        }
        this.standardizedMuSigma?.dispose();
        this.standardizedHistogram?.dispose();
        this.colorCopy?.dispose();
    }
}

function initTexture(
    gl: WebGL2RenderingContext,
    canvas: HTMLCanvasElement | ImageBitmap,
): TextureData {
    const texture = new TextureData(gl, canvas.width, canvas.height, "RGBA");
    texture.uploadCanvas(canvas);
    return texture;
}
