import type { Dimensions } from "$lib/webgl/types";
import * as dicomParser from "dicom-parser";
import { decodeJ2kFrame } from "./dicomJ2k";
import { decodeJpegBaselineFrame } from "./dicomJpegBaseline";
import { decodeJpegLosslessFrame } from "./dicomJpegLossless";
import { dicomDecodeConcurrency, mapPool } from "./mapPool";

/** Transfer syntaxes we decode client-side (plus uncompressed LE). */
export const TRANSFER_SYNTAX = {
    ImplicitVRLittleEndian: "1.2.840.10008.1.2",
    ExplicitVRLittleEndian: "1.2.840.10008.1.2.1",
    JPEGBaseline: "1.2.840.10008.1.2.4.50",
    JPEGExtended: "1.2.840.10008.1.2.4.51",
    /** JPEG Lossless, Nonhierarchical (Process 14). */
    JPEGLosslessP14: "1.2.840.10008.1.2.4.57",
    /** JPEG Lossless, Nonhierarchical, First-Order Prediction (Process 14 SV1). */
    JPEGLossless: "1.2.840.10008.1.2.4.70",
    JPEG2000Lossless: "1.2.840.10008.1.2.4.90",
    JPEG2000: "1.2.840.10008.1.2.4.91",
} as const;

/**
 * Cornerstone also decoded these. We do not, until a stored file needs them:
 * RLE (1.2.840.10008.1.2.5), JPEG-LS (.4.80 / .4.81),
 * Explicit VR Big Endian (1.2.840.10008.1.2.2),
 * Deflated Explicit VR Little Endian (1.2.840.10008.1.2.1.99).
 */

const UNCOMPRESSED = new Set<string>([
    TRANSFER_SYNTAX.ImplicitVRLittleEndian,
    TRANSFER_SYNTAX.ExplicitVRLittleEndian,
]);

/** Lossy JPEG via browser decoder (8-bit). */
const JPEG_LOSSY = new Set<string>([
    TRANSFER_SYNTAX.JPEGBaseline,
    TRANSFER_SYNTAX.JPEGExtended,
]);

const JPEG_LOSSLESS = new Set<string>([
    TRANSFER_SYNTAX.JPEGLosslessP14,
    TRANSFER_SYNTAX.JPEGLossless,
]);

const JPEG2000 = new Set<string>([
    TRANSFER_SYNTAX.JPEG2000Lossless,
    TRANSFER_SYNTAX.JPEG2000,
]);

export type DecodeFrameFn = (frame: Uint8Array) => Promise<Uint8Array>;

export type DecodeDicomOptions = {
    concurrency?: number;
    logId?: string;
    decodeJ2k?: DecodeFrameFn;
    decodeJpegLossy?: DecodeFrameFn;
    decodeJpegLossless?: DecodeFrameFn;
    /** Test-only: override transfer syntax after parse. */
    forceTransferSyntax?: string;
};

export type DecodedDicom = {
    /** One sample per pixel. 16-bit uncompressed pixels stay `Uint16Array`. */
    volume: Uint8Array | Uint16Array;
    dimensions: Dimensions;
    meta: Record<string, unknown>;
    photometricInterpretation?: string;
    transferSyntax: string;
};

export async function decodeDicomBuffer(
    buffer: ArrayBuffer,
    options: DecodeDicomOptions = {},
): Promise<DecodedDicom> {
    const byteArray = new Uint8Array(buffer);
    const dataSet = dicomParser.parseDicom(byteArray);
    const meta = dicomParser.explicitDataSetToJS(dataSet) as Record<
        string,
        unknown
    >;
    const transferSyntax =
        options.forceTransferSyntax ??
        dataSet.string("x00020010") ??
        String(meta.x00020010 ?? "");
    const dimensions = extractDimensions(meta);
    const photometricInterpretation = dataSet.string("x00280004");
    const samplesPerPixel = dataSet.uint16("x00280002") ?? 1;
    const bitsAllocated = dataSet.uint16("x00280100") ?? 8;
    const { width, height, depth } = dimensions;
    const pixelElement = dataSet.elements.x7fe00010;
    if (!pixelElement) {
        throw new Error("DICOM missing PixelData (7FE0,0010)");
    }

    const logId = options.logId ?? "?";

    if (UNCOMPRESSED.has(transferSyntax)) {
        const sampleCount = width * height * depth * samplesPerPixel;
        const bytesPer = bytesPerSample(bitsAllocated);
        const expected = sampleCount * bytesPer;
        // DICOM pads odd-length values to an even number of bytes.
        const padded =
            pixelElement.length === expected ||
            pixelElement.length === expected + 1;
        if (padded) {
            console.info(
                `[dicomDecoder] ${logId}: uncompressed ${width}x${height}x${depth} ` +
                    `(transferSyntax=${transferSyntax}, bits=${bitsAllocated})`,
            );
            const volume = uncompressedSamples(
                dataSet.byteArray.subarray(
                    pixelElement.dataOffset,
                    pixelElement.dataOffset + expected,
                ),
                bitsAllocated,
                sampleCount,
            );
            return {
                volume,
                dimensions,
                meta,
                photometricInterpretation,
                transferSyntax,
            };
        }
        throw new Error(
            `Uncompressed PixelData length ${pixelElement.length} != expected ${expected}`,
        );
    }

    if (JPEG_LOSSY.has(transferSyntax)) {
        if (bitsAllocated > 8) {
            throw new Error(
                `JPEG Baseline/Extended with bitsAllocated=${bitsAllocated} ` +
                    `is not supported (need 8-bit); transferSyntax=${transferSyntax}`,
            );
        }
        const channels = samplesPerPixel >= 3 ? 3 : 1;
        const frameSize = width * height * channels;
        const decode =
            options.decodeJpegLossy ??
            ((frame) => decodeJpegBaselineFrame(frame, samplesPerPixel));
        console.info(
            `[dicomDecoder] ${logId}: JPEG lossy ${depth} frame(s) ` +
                `${width}x${height} (transferSyntax=${transferSyntax})`,
        );
        const volume = await decodeEncapsulatedFrames(
            dataSet,
            pixelElement,
            depth,
            frameSize,
            decode,
            options.concurrency,
        );
        return {
            volume,
            dimensions,
            meta,
            photometricInterpretation,
            transferSyntax,
        };
    }

    if (JPEG_LOSSLESS.has(transferSyntax)) {
        const frameSize = width * height * samplesPerPixel;
        const decode =
            options.decodeJpegLossless ??
            ((frame) => decodeJpegLosslessFrame(frame, bitsAllocated));
        console.info(
            `[dicomDecoder] ${logId}: JPEG lossless ${depth} frame(s) ` +
                `${width}x${height} (transferSyntax=${transferSyntax})`,
        );
        const volume = await decodeEncapsulatedFrames(
            dataSet,
            pixelElement,
            depth,
            frameSize,
            decode,
            options.concurrency,
        );
        return {
            volume,
            dimensions,
            meta,
            photometricInterpretation,
            transferSyntax,
        };
    }

    if (JPEG2000.has(transferSyntax)) {
        const frameSize = width * height * samplesPerPixel;
        const decode = options.decodeJ2k ?? decodeJ2kFrame;
        console.info(
            `[dicomDecoder] ${logId}: JPEG 2000 ${depth} frame(s) ` +
                `${width}x${height} (transferSyntax=${transferSyntax})`,
        );
        const volume = await decodeEncapsulatedFrames(
            dataSet,
            pixelElement,
            depth,
            frameSize,
            decode,
            options.concurrency,
        );
        return {
            volume,
            dimensions,
            meta,
            photometricInterpretation,
            transferSyntax,
        };
    }

    throw new Error(`Unsupported transfer syntax: ${transferSyntax}`);
}

async function decodeEncapsulatedFrames(
    dataSet: dicomParser.DataSet,
    pixelElement: dicomParser.Element,
    depth: number,
    frameSize: number,
    decodeFrame: DecodeFrameFn,
    concurrency?: number,
): Promise<Uint8Array> {
    const volume = new Uint8Array(frameSize * depth);
    const indices = Array.from({ length: depth }, (_, i) => i);
    const limit = concurrency ?? dicomDecodeConcurrency();
    await mapPool(indices, limit, async (frameIndex) => {
        const compressed = readEncapsulatedFrame(
            dataSet,
            pixelElement,
            frameIndex,
            depth,
        );
        const frame = await decodeFrame(compressed);
        if (frame.length !== frameSize) {
            throw new Error(
                `Frame ${frameIndex} length ${frame.length} != ${frameSize}`,
            );
        }
        volume.set(frame, frameIndex * frameSize);
    });
    return volume;
}

/**
 * Encapsulated Pixel Data may omit the Basic Offset Table (DICOM PS3.5 A.4).
 * Heidelberg Spectralis does this; dicom-parser's readEncapsulatedImageFrame
 * then throws. Same fallbacks as Cornerstone WADO Image Loader.
 */
function readEncapsulatedFrame(
    dataSet: dicomParser.DataSet,
    pixelElement: dicomParser.Element,
    frameIndex: number,
    depth: number,
): Uint8Array {
    const bot = pixelElement.basicOffsetTable;
    if (bot && bot.length > 0) {
        return toUint8(
            dicomParser.readEncapsulatedImageFrame(
                dataSet,
                pixelElement,
                frameIndex,
            ),
        );
    }

    const fragments = pixelElement.fragments ?? [];
    if (fragments.length !== depth) {
        const reconstructed = dicomParser.createJPEGBasicOffsetTable(
            dataSet,
            pixelElement,
        );
        return toUint8(
            dicomParser.readEncapsulatedImageFrame(
                dataSet,
                pixelElement,
                frameIndex,
                reconstructed,
            ),
        );
    }

    return toUint8(
        dicomParser.readEncapsulatedPixelDataFromFragments(
            dataSet,
            pixelElement,
            frameIndex,
        ),
    );
}

function bytesPerSample(bitsAllocated: number): number {
    return bitsAllocated > 8 ? 2 : 1;
}

/**
 * Uncompressed pixels, one stored sample each. 8-bit stays a byte. 16-bit
 * stays the full little-endian sample so the viewer can put it in an R16UI
 * texture. Keeping only the low byte made mid-gray pixels look like static
 * while 0 and 65535 still looked black and white.
 */
function uncompressedSamples(
    bytes: Uint8Array | dicomParser.ByteArray,
    bitsAllocated: number,
    sampleCount: number,
): Uint8Array | Uint16Array {
    const raw = toUint8(bytes);
    if (bitsAllocated <= 8) {
        return raw.byteLength === sampleCount ? raw : raw.slice(0, sampleCount);
    }
    if (bitsAllocated !== 16) {
        throw new Error(
            `Unsupported BitsAllocated ${bitsAllocated} for uncompressed pixels`,
        );
    }
    const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const out = new Uint16Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
        out[i] = view.getUint16(i * 2, true);
    }
    return out;
}

function toUint8(bytes: Uint8Array | dicomParser.ByteArray): Uint8Array {
    return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
}

/** Pixel spacing / size helpers shared with the previous cornerstone path. */
export function extractDimensions(meta: Record<string, unknown>): Dimensions {
    const width = Number(meta.x00280011);
    const height = Number(meta.x00280010);
    const depth = Number(meta.x00280008) || 1;

    let res_w = -1,
        res_h = -1,
        res_d = -1;

    const pixelSpacingRaw = meta.x00280030;
    if (typeof pixelSpacingRaw === "string") {
        const pixelSpacing = pixelSpacingRaw.split("\\").map(Number);
        [res_h, res_w] = pixelSpacing;
    }

    try {
        const shared = meta.x52009229 as
            | Array<{ x00289110: Array<Record<string, string>> }>
            | undefined;
        const resolutions = shared?.[0]?.x00289110?.[0];
        if (resolutions?.x00280030) {
            [res_h, res_w] = resolutions.x00280030.split("\\").map(Number);
            res_d = Number(resolutions.x00180050);
        }
    } catch (e) {
        if (depth > 1) {
            console.warn("No depth resolution found in DICOM metadata:", e);
        }
    }

    return {
        width,
        height,
        depth,
        width_mm: width * res_w,
        height_mm: height * res_h,
        depth_mm: depth * res_d,
    };
}
