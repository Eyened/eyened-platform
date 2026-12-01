import type { PixelShaderProgram } from "./FragmentShaderProgram";
import type { DrawingArray } from "./mask.svelte";
import type { RenderTarget } from "./types";

export type TypedArray =
    | Int8Array
    | Uint8Array
    | Uint8ClampedArray
    | Int16Array
    | Uint16Array
    | Int32Array
    | Uint32Array
    | Float32Array
    | Float64Array;
export type ImageType = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

// Framebuffer tagging system to detect cross-context violations
const framebufferOwners = new WeakMap<
    WebGLFramebuffer,
    WebGL2RenderingContext
>();

export function tagFramebuffer(
    gl: WebGL2RenderingContext,
    framebuffer: WebGLFramebuffer,
): void {
    framebufferOwners.set(framebuffer, gl);
}

export function checkFramebufferContext(
    gl: WebGL2RenderingContext,
    framebuffer: WebGLFramebuffer | null,
    label: string,
): boolean {
    if (!framebuffer) return true; // null framebuffer is valid (default framebuffer)

    const owner = framebufferOwners.get(framebuffer);
    if (owner && owner !== gl) {
        const error = new Error(
            `[WebGL Context Violation] Attempted to bind framebuffer from different context. ` +
                `Label: ${label}. ` +
                `This framebuffer was created in a different WebGL context and should be disposed.`,
        );
        console.error(error);
        console.trace("Framebuffer context violation stack trace:");
        return false;
    }

    // If framebuffer is not tagged, tag it now (for framebuffers created before tagging system)
    if (!owner) {
        framebufferOwners.set(framebuffer, gl);
    }

    return true;
}

interface TextureFormat {
    internalFormat: number;
    format: number;
    type: number;
    filtering: number;
}

interface SwapTexture {
    gl: WebGL2RenderingContext;
    texture: WebGLTexture;
    framebuffer: WebGLFramebuffer;
    key: string;
}

const swapManagers = new WeakMap<WebGL2RenderingContext, SwapTextureManager>();
const swapIOCache = new WeakMap<WebGL2RenderingContext, WebGLTexture>();

class SwapTextureManager {
    private swapTextures: Map<string, SwapTexture> = new Map();
    public readonly framebuffer: WebGLFramebuffer;

    constructor(private gl: WebGL2RenderingContext) {
        this.framebuffer = gl.createFramebuffer()!;
        tagFramebuffer(gl, this.framebuffer);
    }

    private getTextureKey(
        format: TextureFormat,
        width: number,
        height: number,
    ): string {
        return `${format.internalFormat}_${width}_${height}_${format.filtering}`;
    }

    getSwapTexture(
        format: TextureFormat,
        width: number,
        height: number,
    ): SwapTexture {
        const key = this.getTextureKey(format, width, height);
        let swap = this.swapTextures.get(key);
        if (!swap) {
            const texture = createTexture(this.gl, format, width, height);
            swap = { gl: this.gl, texture, framebuffer: this.framebuffer, key };
            this.swapTextures.set(key, swap);
        }
        return swap;
    }
}

export function imageToTexture(
    gl: WebGL2RenderingContext,
    image: ImageType,
): WebGLTexture {
    let swapIO = swapIOCache.get(gl);
    if (!swapIO) {
        swapIO = createTextureIO(gl, image.width, image.height);
        swapIOCache.set(gl, swapIO);
    }
    gl.bindTexture(gl.TEXTURE_2D, swapIO);
    gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        image.width,
        image.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        image,
    );
    return swapIO;
}
function getSwapManager(gl: WebGL2RenderingContext): SwapTextureManager {
    let manager = swapManagers.get(gl);
    if (!manager) {
        manager = new SwapTextureManager(gl);
        swapManagers.set(gl, manager);
    }
    return manager;
}

export function createTexture(
    gl: WebGL2RenderingContext,
    format: TextureFormat,
    width: number,
    height: number,
): WebGLTexture {
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format.internalFormat, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, format.filtering);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, format.filtering);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
}

function createTextureIO(
    gl: WebGL2RenderingContext,
    _width: number,
    _height: number,
): WebGLTexture {
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return texture;
}

export function createTextureR8UI(
    gl: WebGL2RenderingContext,
    width: number,
    height: number,
): WebGLTexture {
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8UI,
        width,
        height,
        0,
        gl.RED_INTEGER,
        gl.UNSIGNED_BYTE,
        null,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
}

const INT_FORMAT = {
    format: WebGL2RenderingContext.RED_INTEGER,
    filtering: WebGL2RenderingContext.NEAREST,
};
const FLOAT_FORMAT = {
    format: WebGL2RenderingContext.RED,
    type: WebGL2RenderingContext.UNSIGNED_BYTE,
    filtering: WebGL2RenderingContext.LINEAR,
};
const FLOAT_FORMAT_2CH = {
    format: WebGL2RenderingContext.RG,
    type: WebGL2RenderingContext.FLOAT,
    filtering: WebGL2RenderingContext.NEAREST,
};
const TEXTURE_FORMATS: Record<
    "R8" | "R8UI" | "R16UI" | "R32UI" | "R32F" | "RG32F" | "RGBA",
    TextureFormat
> = {
    // Used for probability maps
    R8: {
        ...FLOAT_FORMAT,
        internalFormat: WebGL2RenderingContext.R8,
    },
    // Used for segmentation maps (8 bit)
    R8UI: {
        ...INT_FORMAT,
        type: WebGL2RenderingContext.UNSIGNED_BYTE,
        internalFormat: WebGL2RenderingContext.R8UI,
    },
    // Used for segmentation maps and 16-bit grayscale images.
    R16UI: {
        ...INT_FORMAT,
        type: WebGL2RenderingContext.UNSIGNED_SHORT,
        internalFormat: WebGL2RenderingContext.R16UI,
    },
    // Used for segmentation maps (32 bit)
    R32UI: {
        ...INT_FORMAT,
        type: WebGL2RenderingContext.UNSIGNED_INT,
        internalFormat: WebGL2RenderingContext.R32UI,
    },
    // Used for float accumulation maps (enface projection, probability sums, etc.)
    R32F: {
        ...FLOAT_FORMAT,
        type: WebGL2RenderingContext.FLOAT,
        internalFormat: WebGL2RenderingContext.R32F,
    },
    // Used for min/max pairs (R=min, G=max)
    RG32F: {
        ...FLOAT_FORMAT_2CH,
        internalFormat: WebGL2RenderingContext.RG32F,
    },
    RGBA: {
        format: WebGL2RenderingContext.RGBA,
        type: WebGL2RenderingContext.UNSIGNED_BYTE,
        filtering: WebGL2RenderingContext.LINEAR,
        internalFormat: WebGL2RenderingContext.RGBA8,
    },
};

export class TextureData {
    private _texture: WebGLTexture | null = null;

    private cpuData:
        | Uint8Array
        | Uint16Array
        | Uint32Array
        | Float32Array
        | null = null;
    private gpuDirty = false;
    private cpuDirty = false;
    readonly textureFormat: TextureFormat;
    readonly renderTarget: RenderTarget;
    private arrayType: new (
        length: number,
    ) => Uint8Array | Uint16Array | Uint32Array | Float32Array;
    private numChannels: number;

    constructor(
        private readonly gl: WebGL2RenderingContext,
        public readonly width: number,
        public readonly height: number,
        private readonly format: keyof typeof TEXTURE_FORMATS,
    ) {
        this.textureFormat = TEXTURE_FORMATS[this.format];
        this.numChannels =
            this.textureFormat.format === WebGL2RenderingContext.RGBA
                ? 4
                : this.textureFormat.format === WebGL2RenderingContext.RG
                  ? 2
                  : 1;

        if (
            this.format === "R8" ||
            this.format === "R8UI" ||
            this.format === "RGBA"
        ) {
            this.arrayType = Uint8Array;
        } else if (this.format === "R16UI") {
            this.arrayType = Uint16Array;
        } else if (this.format === "R32UI") {
            this.arrayType = Uint32Array;
        } else if (this.format === "R32F" || this.format === "RG32F") {
            this.arrayType = Float32Array;
        } else {
            throw new Error(`Unsupported format: ${this.format}`);
        }
        this.renderTarget = {
            framebuffer: getSwapManager(gl).framebuffer,
            width: this.width,
            height: this.height,
            left: 0,
            bottom: 0,
            attachments: [gl.COLOR_ATTACHMENT0],
        };
    }

    private _getTexture(): WebGLTexture {
        if (!this._texture) {
            this._texture = createTexture(
                this.gl,
                this.textureFormat,
                this.width,
                this.height,
            );
        }
        return this._texture;
    }

    private _getData(): DrawingArray {
        if (!this.cpuData) {
            this.cpuData = new this.arrayType(
                this.width * this.height * this.numChannels,
            );
        }
        return this.cpuData;
    }

    private updateGPU(): void {
        // uploads data to GPU if needed
        if (this.gpuDirty) {
            const gl = this.gl;
            const { format, type } = this.textureFormat;
            gl.bindTexture(gl.TEXTURE_2D, this._getTexture());
            // R16 rows are width*2 bytes and are not always 4-byte aligned.
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.texSubImage2D(
                gl.TEXTURE_2D,
                0,
                0,
                0,
                this.width,
                this.height,
                format,
                type,
                this._getData(),
            );
            this.gpuDirty = false;
        }
    }

    private updateCPU(): void {
        // reads data from GPU if needed
        if (this.cpuDirty) {
            const gl = this.gl;
            const { internalFormat } = this.textureFormat;
            const data = this._getData();

            if (
                !checkFramebufferContext(
                    gl,
                    this.renderTarget.framebuffer,
                    "TextureData.updateCPU",
                )
            ) {
                console.error(
                    "Skipping updateCPU due to framebuffer context violation",
                );
                return;
            }

            gl.bindFramebuffer(gl.FRAMEBUFFER, this.renderTarget.framebuffer);
            gl.framebufferTexture2D(
                gl.FRAMEBUFFER,
                gl.COLOR_ATTACHMENT0,
                gl.TEXTURE_2D,
                this._getTexture(),
                0,
            );
            readDataFromFrameBuffer(
                gl,
                internalFormat,
                this.width,
                this.height,
                this.numChannels,
                data,
            );
            this.cpuDirty = false;
        }
    }

    get texture(): WebGLTexture {
        // ensure GPU data is up to date
        this.updateGPU();
        return this._getTexture();
    }

    get data(): DrawingArray {
        // ensure CPU data is up to date
        this.updateCPU();
        return this._getData();
    }

    uploadData(data: DrawingArray): void {
        this._getData().set(data);
        this.gpuDirty = true;
        this.cpuDirty = false;
    }

    uploadCanvas(canvas: HTMLCanvasElement | ImageBitmap) {
        if (this.format !== "RGBA") {
            // TODO: perhaps we could convert canvas to grayscale to support other formats
            throw new Error("uploadCanvas is only supported for RGBA textures");
        }
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            0,
            0,
            canvas.width,
            canvas.height,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            canvas,
        );
        this.gpuDirty = false;
        this.cpuDirty = true;
    }

    clearData(): void {
        this._getData().fill(0);
        this.gpuDirty = true;
        this.cpuDirty = false;
    }

    passShader(shader: PixelShaderProgram, uniforms: any): void {
        // sync GPU data with CPU data if needed
        this.updateGPU();
        const gl = this.gl;
        const swap = getSwapManager(gl).getSwapTexture(
            this.textureFormat,
            this.width,
            this.height,
        );

        // Check framebuffer context before binding
        if (
            !checkFramebufferContext(
                gl,
                swap.framebuffer,
                "TextureData.passShader",
            )
        ) {
            console.error(
                "Skipping passShader due to framebuffer context violation",
            );
            return;
        }

        // Bind the framebuffer and attach the swap texture
        gl.bindFramebuffer(gl.FRAMEBUFFER, swap.framebuffer);
        gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            swap.texture,
            0,
        );

        // Execute the shader (renders to swap texture)
        shader.pass(this.renderTarget, uniforms);

        // Swap textures
        const current = this.texture;
        // use swap texture as current texture
        this._texture = swap.texture;
        // update texture in swap so it can be reused
        swap.texture = current;

        // Mark CPU data as dirty since GPU data has changed
        this.cpuDirty = true;
    }

    markGPUDirty(): void {
        this.gpuDirty = true;
        this.cpuDirty = false;
    }

    markCPUDirty(): void {
        this.cpuDirty = true;
    }

    /** GPU was written directly (e.g. FBO render); do not upload stale CPU on texture access. */
    markGPUCurrent(): void {
        this.gpuDirty = false;
        this.cpuDirty = true;
    }

    dispose(): void {
        if (this._texture) {
            this.gl.deleteTexture(this._texture);
            this._texture = null;
        }
        this.cpuData = null;
    }
}

export class BitMaskTexture {
    readonly bitmask: number;
    textureData: TextureData;

    constructor(
        readonly textureDataAllocation: TextureDataAllocation,
        readonly index: number,
    ) {
        this.textureData = textureDataAllocation.textureData;
        this.bitmask = 1 << index;
    }

    get texture(): WebGLTexture {
        return this.textureData.texture;
    }

    passShader(shader: PixelShaderProgram, uniforms: any): void {
        uniforms.u_bitmask = this.bitmask;
        uniforms.u_current = this.textureData.texture;
        this.textureData.passShader(shader, uniforms);
    }

    clearData(): void {
        const cpuData = this.textureData.data;
        for (let i = 0; i < cpuData.length; i++) {
            cpuData[i] &= ~this.bitmask;
        }
        this.textureData.markGPUDirty();
    }

    getData(value: number = 1): Uint8Array {
        const data = this.textureData.data;
        const result = new Uint8Array(data.length);
        for (let i = 0; i < data.length; i++) {
            if (data[i] & this.bitmask) {
                result[i] = value;
            } else {
                result[i] = 0;
            }
        }
        return result;
    }

    setData(data: TypedArray): void {
        const cpuData = this.textureData.data;
        for (let i = 0; i < data.length; i++) {
            if (data[i] > 0) {
                cpuData[i] |= this.bitmask;
            } else {
                cpuData[i] &= ~this.bitmask;
            }
        }
        this.textureData.markGPUDirty();
    }

    dispose(): void {
        this.textureDataAllocation.freeMask(this);
    }
}

class TextureDataAllocation {
    private masks: (BitMaskTexture | null)[] = Array(8).fill(null);

    constructor(
        private readonly manager: BinaryMaskManager,
        public readonly textureData: TextureData,
    ) {}

    allocateMask(): BitMaskTexture | null {
        for (let i = 0; i < this.masks.length; i++) {
            if (this.masks[i] === null) {
                const mask = new BitMaskTexture(this, i);
                this.masks[i] = mask;
                return mask;
            }
        }
        return null;
    }

    freeMask(mask: BitMaskTexture): void {
        this.masks[mask.index] = null;
        if (this.isEmpty()) {
            this.manager.freeAllocation(this);
        }
    }

    isFull(): boolean {
        return this.masks.every((mask) => mask !== null);
    }

    isEmpty(): boolean {
        return this.masks.every((mask) => mask === null);
    }
}

export class BinaryMaskManager {
    private allocations: Map<string, TextureDataAllocation[]> = new Map();

    constructor(private readonly gl: WebGL2RenderingContext) {}

    private getKey(width: number, height: number): string {
        return `${width}_${height}`;
    }

    private getAllocations(
        width: number,
        height: number,
    ): TextureDataAllocation[] {
        const key = this.getKey(width, height);
        return this.allocations.get(key) || [];
    }

    allocateMask(width: number, height: number): BitMaskTexture {
        const allocations = this.getAllocations(width, height);

        // Try to allocate from existing TextureData instances
        for (const allocation of allocations) {
            const mask = allocation.allocateMask();
            if (mask) {
                return mask;
            }
        }

        // If all TextureData instances are full, create a new one
        const newAllocation = new TextureDataAllocation(
            this,
            new TextureData(this.gl, width, height, "R8UI"),
        );
        const key = this.getKey(width, height);
        this.allocations.set(key, [...allocations, newAllocation]);
        return newAllocation.allocateMask()!;
    }

    /**
     * @internal: should be called by TextureDataAllocation
     * Use BinaryMask.dispose() instead
     */
    freeAllocation(allocation: TextureDataAllocation): void {
        const key = this.getKey(
            allocation.textureData.width,
            allocation.textureData.height,
        );
        const allocations = this.allocations.get(key)!;
        const index = allocations.indexOf(allocation);
        if (index !== -1) {
            allocations.splice(index, 1);
            if (allocations.length === 0) {
                this.allocations.delete(key);
            }
        }
    }
}

/**
 * Reads data from a framebuffer and converts it to the correct number of channels
 * Writes to target, which must be a TypedArray with the correct number of channels
 */
function readDataFromFrameBuffer(
    gl: WebGL2RenderingContext,
    internalFormat: number,
    width: number,
    height: number,
    numChannels: number,
    target: TypedArray,
) {
    // NOTE: We can only read RGBA_INTEGER, UNSIGNED_INTEGER for UI formats
    // or RGBA, UNSIGNED_BYTE for non-UI formats
    // see: https://webgl2fundamentals.org/webgl/lessons/webgl-readpixels.html
    let pixels;
    switch (internalFormat) {
        case gl.R8UI:
        case gl.R16UI:
        case gl.R32UI:
            pixels = new Uint32Array(width * height * 4);
            gl.readPixels(
                0,
                0,
                width,
                height,
                gl.RGBA_INTEGER,
                gl.UNSIGNED_INT,
                pixels,
            );
            break;
        case gl.R8:
        case gl.RGBA8:
            pixels = new Uint8Array(width * height * 4);
            gl.readPixels(
                0,
                0,
                width,
                height,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                pixels,
            );
            break;
        case gl.R32F:
        case gl.RG32F:
            pixels = new Float32Array(width * height * 4);
            gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, pixels);
            break;
        default:
            // Add other cases above as needed
            throw new Error(`Unsupported internal format: ${internalFormat}`);
    }

    // Now convert the pixels to the correct number of channels
    for (let i = 0; i < width * height; i++) {
        const i_pixel = i * 4;
        for (let j = 0; j < numChannels; j++) {
            target[i * numChannels + j] = pixels[i_pixel + j];
        }
    }
}
