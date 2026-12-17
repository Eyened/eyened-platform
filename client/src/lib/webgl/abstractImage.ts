import { Matrix } from "$lib/matrix";
import type {
    ImageGET,
    ModelSegmentationGET,
    SegmentationGET,
} from "../../types/openapi_types";
import type { Dimensions, RenderBounds } from "./types";
import type { WebGL } from "./webgl";
import { SvelteMap } from "svelte/reactivity";
import { ImageHistory } from "./imageHistory.svelte";
import { SegmentationItem } from "./segmentationItem.svelte";

export abstract class AbstractImage {
    public readonly width: number;
    public readonly height: number;
    public readonly depth: number;
    abstract texture: WebGLTexture;

    /**
     * Optional OCTA angio_flow companion (same W×H×D as structural).
     * Structural `texture` / `data` remain the segmentation lattice.
     */
    flowTexture: WebGLTexture | null = null;
    /** Set in dispose(); in-flight flow loads must not upload after this. */
    disposed = false;
    readonly flowAbort = new AbortController();

    get hasFlow(): boolean {
        return this.flowTexture !== null;
    }

    // in micrometers / pixel
    public readonly resolution: { x: number; y: number; z: number };
    transform: Matrix = Matrix.identity;

    // Cache segmentation items per annotation type + id (ids can overlap across types)
    public readonly segmentationItems = new SvelteMap<
        string,
        SegmentationItem
    >();
    /** What was changed on it, in every viewport showing it. */
    readonly history = new ImageHistory();
    public readonly orientation: "axial" | "enface";
    constructor(
        public readonly instance: ImageGET,
        public readonly webgl: WebGL,
        public readonly image_id: string,
        public readonly dimensions: Dimensions,
        public readonly meta: any,
    ) {
        const { width, height, depth, width_mm, height_mm, depth_mm } =
            this.dimensions;
        this.width = width;
        this.height = height;
        this.depth = depth;

        // `_proj` is already enface (keeps mm world aspect via getAspectRatio).
        // Axial = OCT B-scan volumes only (not square isotropic IR stacks tagged OCT).
        if (image_id.endsWith("_proj")) {
            this.orientation = "enface";
        } else if (
            instance.modality === "OCT" &&
            instance.resolution_axial &&
            instance.resolution_axial > 0
        ) {
            const { width, height, width_mm, height_mm } = this.dimensions;
            const squareIso =
                width_mm > 0 &&
                height_mm > 0 &&
                Math.max(width_mm / width, height_mm / height) /
                    Math.min(width_mm / width, height_mm / height) <
                    1.1 &&
                Math.max(width, height) / Math.min(width, height) < 1.1;
            this.orientation = squareIso ? "enface" : "axial";
        } else {
            this.orientation = "enface";
        }

        this.resolution = {
            x: (1000 * width_mm) / width,
            y: (1000 * height_mm) / height,
            z: (1000 * depth_mm) / depth,
        };
        this.initTransform();
    }

    abstract is3D: boolean;
    abstract is2D: boolean;

    /**
     * When false, only Original + CLAHE are offered (volumes / grayscale).
     * Color fundus bitmaps set this true so CE / channels / etc. appear.
     */
    supportsColorRenderModes = false;

    /**
     * Initial window in 0–1. Set for 16-bit images so the used sample
     * range, not the whole 0–65535, fills the display.
     */
    displayWindow: { min: number; max: number } | undefined = undefined;

    /**
     * 65535 when the texture is R16UI. The grayscale shader divides by this.
     * An RGBA image, including 8-bit gray stored as RGB, leaves it unset.
     */
    grayLevels: number | undefined = undefined;

    getAspectRatio() {
        const { width, height, width_mm, height_mm } = this.dimensions;
        if (width_mm <= 0 || height_mm <= 0) {
            return 1;
        }
        return (height * width_mm) / (height_mm * width);
    }

    initTransform() {
        const aspectRatio = this.getAspectRatio();
        this.transform = Matrix.from_translate_scale(0, 0, aspectRatio, 1);
    }

    getRenderBounds(rect: DOMRect): RenderBounds | null {
        const gl = this.webgl.gl;

        const canvas: HTMLCanvasElement = gl.canvas as HTMLCanvasElement;

        if (
            rect.bottom < 0 ||
            rect.top > canvas.clientHeight ||
            rect.right < 0 ||
            rect.left > canvas.clientWidth
        ) {
            return null; // it's off screen
        }
        const width = rect.width + 1; //rect.right - rect.left + 1;
        const height = rect.height; //rect.bottom - rect.top;
        const left = rect.left;
        const bottom = canvas.clientHeight - rect.bottom; //canvas.clientHeight - rect.bottom + 1;
        const result = { left, bottom, width, height };
        return result;
    }

    /**
     * Get a cleared canvas context for one stroke. It is the caller's until releaseDrawingCtx gives it back for reuse,
     * so a stroke that waits for its slice keeps its pixels.
     */
    _drawingContext: CanvasRenderingContext2D | null = null;
    getDrawingCtx(width: number = this.width, height: number = this.height) {
        const ctx =
            this._drawingContext ??
            document
                .createElement("canvas")
                .getContext("2d", { willReadFrequently: true })!;
        this._drawingContext = null;
        const canvas = ctx.canvas;
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        ctx.clearRect(0, 0, width, height);
        return ctx;
    }
    releaseDrawingCtx(ctx: CanvasRenderingContext2D) {
        this._drawingContext = ctx;
    }

    /**
     * Get a canvas context that can be used to export segmentations
     * the same canvas is reused, so meant for single use only
     * it is cleared before each use
     */
    _ioContext: CanvasRenderingContext2D | null = null;
    getIOCtx() {
        if (!this._ioContext) {
            // create empty canvas used from drawing annotations
            const canvas = document.createElement("canvas");
            canvas.width = this.width;
            canvas.height = this.height;
            this._ioContext = canvas.getContext("2d", {
                willReadFrequently: true,
            })!;
        }
        this._ioContext.clearRect(0, 0, this.width, this.height);
        return this._ioContext;
    }

    private segmentationItemKey(
        segmentation: SegmentationGET | ModelSegmentationGET,
    ): string {
        return `${segmentation.annotation_type}_${segmentation.id}`;
    }

    getOrCreateSegmentationItem(
        segmentation: SegmentationGET | ModelSegmentationGET,
    ): SegmentationItem {
        const key = this.segmentationItemKey(segmentation);
        const cached = this.segmentationItems.get(key);
        if (cached) {
            return cached;
        }

        const segmentationItem = new SegmentationItem(this, segmentation);
        this.segmentationItems.set(key, segmentationItem);
        return segmentationItem;
    }

    /**
     * Dispose of all resources associated with this image.
     * Should be called when the image is no longer needed, especially before
     * navigating away or destroying the WebGL context.
     */
    dispose(): void {
        this.disposed = true;
        this.flowAbort.abort();
        if (this.flowTexture) {
            this.webgl.gl.deleteTexture(this.flowTexture);
            this.flowTexture = null;
        }
        // Dispose all segmentation items
        for (const segmentationItem of this.segmentationItems.values()) {
            segmentationItem.dispose();
        }
        this.segmentationItems.clear();

        // Clear canvas contexts
        this._drawingContext = null;
        this._ioContext = null;
    }
}
