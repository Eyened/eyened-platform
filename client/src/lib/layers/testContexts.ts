import {
    SegmentationContext,
    type Segmentation,
} from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
import type { SaveState } from "$lib/saving/saveTracker.svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { fromStore, writable, type Writable } from "svelte/store";
import { vi } from "vitest";
import { DistanceLines, type Line } from "./distanceLines.svelte";
import { BlendStyles } from "./blendStyles";
import { GridLayers } from "./gridLayers.svelte";
import { selectedHistory } from "./objectHistory";
import { canEditSelected } from "./selectedObject";
import { LayerSelection } from "./layerSelection.svelte";
import { PointsetState } from "./pointsets";
import { twinNumbers, type ImageMeta } from "$lib/workspace/imageMeta";
import { readLayerArea, writeLayerArea } from "$lib/workspace/workspacePrefs";
import { formAnnotations } from "$lib/data/stores.svelte";
import type {
    FormAnnotationGET,
    ModelSegmentationGET,
    SegmentationGET,
} from "../../types/openapi_types";

export const ME = 5;

/** A synthetic grader segmentation. */
export function graderSegmentation(
    id: number,
    creatorId: number,
    name: string,
    over: Partial<SegmentationGET> = {},
): SegmentationGET {
    return {
        id,
        image_id: "inst-1",
        annotation_type: "grader_segmentation",
        data_representation: "DualBitMask",
        sparse_axis: null,
        threshold: 0.5,
        reference_segmentation_id: null,
        creator: { id: creatorId, name: `Grader ${creatorId}` },
        feature: { id: 100 + id, name },
        tags: [],
        ...over,
    } as unknown as SegmentationGET;
}

/** A synthetic model segmentation. */
export function modelSegmentation(
    id: number,
    name: string,
): ModelSegmentationGET {
    return {
        id,
        image_id: "inst-1",
        annotation_type: "model_segmentation",
        data_representation: "Probability",
        sparse_axis: null,
        threshold: 0.5,
        creator: { id: 99, name: "Model" },
        feature: { id: 200 + id, name },
        tags: [],
    } as unknown as ModelSegmentationGET;
}

/** A synthetic registration of patient 1's right eye, put in the store. */
export function reg(
    id: number,
    creatorId: number,
    form_data: Record<string, unknown>,
    over: Partial<FormAnnotationGET> = {},
) {
    const a = {
        id,
        form_schema_id: 4,
        patient_id: 1,
        laterality: "R",
        image_id: "elsewhere",
        creator: { id: creatorId, name: `Grader ${creatorId}` },
        form_data,
        ...over,
    } as unknown as FormAnnotationGET;
    formAnnotations.set(id, a);
    return a;
}

/** A synthetic loaded 2D image of patient 1. */
export function fakeImage(
    id: string,
    over: {
        modality?: string;
        date?: string;
        laterality?: string;
        device?: { manufacturer: string; model: string };
    } = {},
) {
    return {
        image_id: id,
        is2D: true,
        is3D: false,
        width: 100,
        height: 100,
        supportsColorRenderModes: true,
        instance: {
            id,
            patient: { id: 1 },
            study: { id: 2, date: over.date ?? "2024-03-12" },
            laterality: over.laterality ?? "R",
            modality: over.modality ?? "Autofluorescence",
            device: over.device ?? {
                manufacturer: "Heidelberg",
                model: "Spectralis",
            },
        },
    };
}

/** The window fake; two calls share one, as two viewports share their window. */
export interface TestWindow {
    pointsets: PointsetState;
    blendStyles: BlendStyles;
    images: SvelteMap<string, unknown>;
    registration: unknown;
    topViewers: Map<unknown, unknown>;
    octaFlowReady: SvelteMap<string, boolean>;
    readonly twins: Map<string, string>;
}

/** The contexts a Layers section reads, with one save-state store per segmentation id. */
export function layersContexts(
    instanceId = "inst-1",
    over: {
        resolution?: { x: number; y: number; z: number };
        is3D?: boolean;
        getMask?: (index: number) => unknown;
        /** Every slice state's initial load, and whether its slice has nothing; null before any slice state exists. */
        slice?: { loaded?: Promise<void>; isEmptyForSlice?: boolean } | null;
        /** The image's model keypoints, for the AI grid. */
        cfKeypoints?: { fovea_xy: number[]; disc_edge_xy: number[] };
        /** Image ids registered to this one. */
        linked?: string[];
        /** Other loaded images, in strip order. */
        images?: ReturnType<typeof fakeImage>[];
        /** A window from an earlier call. */
        win?: TestWindow;
    } = {},
) {
    const sync = new Map<number, Writable<SaveState>>();
    const getMask = over.getMask ?? (() => undefined);
    const items = new Map<string, unknown>();
    const image = {
        width: 100,
        height: 100,
        is3D: over.is3D ?? false,
        is2D: !(over.is3D ?? false),
        resolution: over.resolution ?? { x: -1, y: -1, z: -1 },
        image_id: instanceId,
        supportsColorRenderModes: true,
        instance: {
            id: instanceId,
            patient: { id: 1 },
            study: { id: 2, date: "2022-05-10" },
            laterality: "R",
            modality: "ColorFundus",
            device: { manufacturer: "Topcon", model: "Maestro2" },
            cf_keypoints: over.cfKeypoints ?? null,
        },
        getOrCreateSegmentationItem(segmentation: Segmentation) {
            const key = `${segmentation.annotation_type}_${segmentation.id}`;
            if (!items.has(key)) {
                if (!sync.has(segmentation.id))
                    sync.set(segmentation.id, writable<SaveState>("synced"));
                const syncState = sync.get(segmentation.id)!;
                const saveState = fromStore(syncState);
                items.set(key, {
                    segmentation,
                    image,
                    // The real item lists its B-scans' savers; one stands in for them.
                    savers: [
                        {
                            get state() {
                                return saveState.current;
                            },
                            get failed() {
                                return saveState.current === "error";
                            },
                            flush: vi.fn(async () => {}),
                        },
                    ],
                    loading: false,
                    threshold: 0.5,
                    importOther: vi.fn(async () => {}),
                    savedScanIndices: [],
                    getSegmentationState: (index: number) => {
                        if (over.slice === null) return undefined;
                        return {
                            loaded: over.slice?.loaded ?? Promise.resolve(),
                            isEmptyForSlice:
                                over.slice?.isEmptyForSlice ?? false,
                            mask: getMask(index),
                        };
                    },
                    isEmptyForSlice: () => false,
                    getMask,
                });
            }
            return items.get(key);
        },
    };
    const selection = new LayerSelection();
    const segmentationContext = new SegmentationContext(
        instanceId,
        0,
        {} as never,
        image as never,
        selection,
    );
    const mainViewerContext = {
        segmentationContext,
        selection,
        alpha: 1,
        hidden: new SvelteSet<Line | number>(),
        saveOpacity: vi.fn(),
        getFeatureColor: () => [255, 0, 0],
        setFeatureColor: vi.fn(),
        isMaskingApplied: () => true,
        toggleMasking: vi.fn(),
        highlightedSegmentationItem: undefined,
        applyConnectedComponents: new SvelteSet<unknown>(),
        toggleConnectedComponents(item: unknown) {
            if (!this.applyConnectedComponents.delete(item))
                this.applyConnectedComponents.add(item);
        },
    };
    const registration = {
        getLinkedImgIds: () => new Set(over.linked ?? []),
        getRegistrationItem: () => undefined,
        mapPosition: (_from: string, _to: string, p: unknown) => p,
    };
    const others = over.images ?? [];
    const win: TestWindow = over.win ?? {
        pointsets: new PointsetState(),
        blendStyles: new BlendStyles(),
        images: new SvelteMap<string, unknown>(),
        registration,
        topViewers: new Map(),
        octaFlowReady: new SvelteMap<string, boolean>(),
        // As ViewerWindowContext: twin numbers over the window's images in strip order.
        get twins() {
            return twinNumbers(
                workspace.catalogue,
                (i) =>
                    (win.images.get(i) as { instance: ImageMeta } | undefined)
                        ?.instance,
            );
        },
    };
    for (const loaded of [image, ...others])
        win.images.set(loaded.image_id, loaded);
    // Reactive like the real Workspace, so a section re-renders after it writes the fraction.
    const fraction = fromStore(writable(0.85));
    const area = fromStore(writable(readLayerArea()));
    const workspace = {
        catalogue: [image.image_id, ...others.map((i) => i.image_id)],
        arm: vi.fn(),
        cantArmReason: () => null,
        armedTool: "cursor",
        isArmed: () => false,
        get etdrsFraction() {
            return fraction.current;
        },
        set etdrsFraction(value: number) {
            fraction.current = value;
        },
        etdrsSlot: 0,
        get layerArea() {
            return area.current;
        },
        setLayerArea(on: boolean) {
            area.current = on;
            writeLayerArea(on);
        },
        scalePicks: new SvelteMap<string, unknown>(),
    };
    const viewerContext = {
        image,
        index: 0,
        axis: 0,
        activePanels: new SvelteSet<string>(),
        addOverlay: vi.fn(() => vi.fn()),
        returnFocus: vi.fn(),
        viewerWindowContext: win,
    };
    const globalContext = {
        user: { id: ME },
        canEdit: (a: { annotation_type?: string; creator: { id: number } }) =>
            a.annotation_type !== "model_segmentation" && a.creator.id === ME,
    };
    const grids = new GridLayers(
        viewerContext as never,
        registration as never,
        {
            get radiusFraction() {
                return workspace.etdrsFraction;
            },
        },
        selection,
    );
    const distance = new DistanceLines();
    const context = new Map<string, unknown>([
        ["globalContext", globalContext],
        ["viewerContext", viewerContext],
        ["mainViewerContext", mainViewerContext],
        ["workspace", workspace],
    ]);
    return {
        context,
        /** As MainViewer's: the selected object's undo history. */
        get history() {
            return selectedHistory(this as never, (selected) =>
                canEditSelected(selected, this as never, globalContext),
            );
        },
        sync,
        segmentationContext,
        viewerContext,
        mainViewerContext,
        globalContext,
        grids,
        distance,
        selection,
        win,
        workspace,
    };
}
