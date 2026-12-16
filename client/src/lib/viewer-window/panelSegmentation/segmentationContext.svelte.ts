import { modelSegmentations, segmentations } from "$lib/data/stores.svelte";
import { segmentationPlaneSize } from "$lib/webgl/segmentationProjection";
import { SegmentationItem } from "$lib/webgl/segmentationItem.svelte";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import type { LayerSelection } from "$lib/layers/layerSelection.svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import type {
    ModelSegmentationGET,
    SegmentationGET,
} from "../../../types/openapi_types";
import type { ImageBox } from "./segmentationRegion";
import type { ViewerWindowContext } from "../viewerWindowContext.svelte";
import { subfeatureBit } from "./subfeatureBits";

export type Segmentation = SegmentationGET | ModelSegmentationGET;

export function getSegmentationKey(segmentation: Segmentation): string {
    return `${segmentation.annotation_type}_${segmentation.id}`;
}
function matchesAxis(segmentation: Segmentation, axis: number): boolean {
    return (
        segmentation.sparse_axis == null ||
        segmentation.sparse_axis == undefined ||
        segmentation.sparse_axis == axis
    );
}
export class SegmentationContext {
    public graderSegmentations: SegmentationGET[] = $derived(
        segmentations.filter(
            (s) => s.image_id == this.instanceId && matchesAxis(s, this.axis),
        ),
    );

    public modelSegmentations: ModelSegmentationGET[] = $derived(
        modelSegmentations.filter(
            (s) => s.image_id == this.instanceId && matchesAxis(s, this.axis),
        ),
    );

    /** A group's explicit open state; keys are "ai" or a creator id. */
    public readonly groupOpen = new SvelteMap<string, boolean>();
    public shownSegmentations = new SvelteSet<string>();

    public visibleGraderSegmentations: SegmentationGET[] = $derived(
        this.graderSegmentations.filter((s) =>
            this.shownSegmentations.has(getSegmentationKey(s)),
        ),
    );

    public visibleModelSegmentations: ModelSegmentationGET[] = $derived(
        this.modelSegmentations.filter((s) =>
            this.shownSegmentations.has(getSegmentationKey(s)),
        ),
    );

    /** Multi-class overlay opacity for the selected class vs other visible classes. */
    public multiClassActiveAlpha = $state(1);
    public multiClassInactiveAlpha = $state(0.2);
    /** The selected segmentation: the one Draw tools, undo and the pipette act on. Setting it selects it; clearing it ends only a segmentation selection. */
    get segmentationItem(): SegmentationItem | undefined {
        return this.selection.segmentationItem();
    }
    set segmentationItem(item: SegmentationItem | undefined) {
        if (item) this.selection.select({ kind: "segmentation", item });
        else if (this.selection.value?.kind === "segmentation")
            this.selection.select(null);
    }
    /** The slices marked as having segmentation: the selected segmentation's, or every shown one's while none is selected. */
    public scan_indices: number[] = $derived.by(() => {
        const selected = this.segmentationItem;
        if (selected) return selected.savedScanIndices;
        const shown = [
            ...this.visibleGraderSegmentations,
            ...this.visibleModelSegmentations,
        ];
        const slices = shown.flatMap(
            (s) =>
                // Only reads: making an item here would change state inside a derived.
                this.image.segmentationItems.get(getSegmentationKey(s))
                    ?.savedScanIndices ??
                s.scan_indices ??
                [],
        );
        return slices
            .sort((a, b) => a - b)
            .filter((slice, i, all) => slice !== all[i - 1]);
    });

    // active mask indices for multi-label / multi-class segmentations
    public activeIndices: number | number[] = $state([]);
    /** True while a segmentation stroke is in progress (pointer/keyboard). Used by multi-label overlay. */
    public isDrawing = $state(false);

    /** Drag-to-define region tool for new segmentations. */
    public regionToolActive = $state(false);
    /** Opens the New segmentation modal, with the drawn region box if there is one; assign a new object per open. */
    public createDialog: { box?: ImageBox } | null = $state(null);
    /** The header's progress text while a quick create or a duplicate saves; New is hidden meanwhile. */
    public busy: "Creating…" | "Duplicating…" | null = $state(null);
    /** The last quick create or duplicate failure, shown at the top of the section until the next one starts. */
    public failed: string | null = $state(null);
    /** The last stroke's failure in this viewport, shown at its top until closed or until a stroke works. */
    public drawFailed: string | null = $state(null);

    /** Per-segmentation bitmask: bit (i-1) = 1 means subfeature i is shown in multi-class / multi-label shaders. */
    private visibleFeatureMaskBySegmentationKey = new SvelteMap<
        string,
        number
    >();

    constructor(
        public readonly instanceId: string,
        public readonly axis: number,
        public readonly viewerWindowContext: ViewerWindowContext,
        public readonly image: AbstractImage,
        /** The viewport's selection; this context reads and writes its segmentation. */
        public readonly selection: LayerSelection,
    ) {}

    getSegmentationItem(segmentation: Segmentation): SegmentationItem {
        return this.image.getOrCreateSegmentationItem(segmentation);
    }

    getSegmentationItemById(
        segmentationId: number,
    ): SegmentationItem | undefined {
        const segmentation =
            this.graderSegmentations.find((s) => s.id === segmentationId) ||
            this.modelSegmentations.find((s) => s.id === segmentationId);

        return segmentation
            ? this.image.getOrCreateSegmentationItem(segmentation)
            : undefined;
    }

    /** AI and the grader's own group start open, colleagues' groups closed. */
    isGroupOpen(key: string, userId: number): boolean {
        return (
            this.groupOpen.get(key) ?? (key === "ai" || key === String(userId))
        );
    }

    toggleGroup(key: string, userId: number): void {
        this.groupOpen.set(key, !this.isGroupOpen(key, userId));
    }

    toggleShowSegmentation(segmentation: Segmentation) {
        const key = getSegmentationKey(segmentation);

        if (this.shownSegmentations.has(key)) {
            this.shownSegmentations.delete(key);
        } else {
            this.shownSegmentations.add(key);
        }
    }

    hideAll() {
        // Hide all segmentations by clearing the shown set
        this.shownSegmentations.clear();
    }

    showOnlySegmentation(segmentation: Segmentation) {
        const key = getSegmentationKey(segmentation);
        this.shownSegmentations.clear();
        this.shownSegmentations.add(key);
    }

    /**
     * After creating a segmentation: activate it for drawing, show only it in the
     * viewer, expand the current user's panel, and collapse/hide other graders + AI.
     */
    activateForDrawing(segmentation: Segmentation, creatorId: number) {
        const item = this.getSegmentationItem(segmentation);
        this.segmentationItem = item;
        this.showOnlySegmentation(segmentation);

        this.groupOpen.clear();
        this.groupOpen.set(String(creatorId), true);
        this.groupOpen.set("ai", false);

        const rep = segmentation.data_representation;
        if (rep === "MultiClass" || rep === "MultiLabel") {
            this.activeIndices = 1;
        } else {
            this.activeIndices = [];
        }
        this.viewerWindowContext.viewState?.resetDrawToggles();
    }

    private activeSegmentationKey(): string | undefined {
        return this.segmentationItem
            ? getSegmentationKey(this.segmentationItem.segmentation)
            : undefined;
    }

    isActiveSegmentation(segmentation: Segmentation): boolean {
        return (
            this.activeSegmentationKey() === getSegmentationKey(segmentation)
        );
    }

    /** Select a segmentation for editing (pipette / panel); does not toggle off if already active. */
    activateSegmentationItem(segmentationItem: SegmentationItem) {
        const key = getSegmentationKey(segmentationItem.segmentation);
        this.segmentationItem = segmentationItem;
        this.shownSegmentations.add(key);

        const rep = segmentationItem.segmentation.data_representation;
        if (rep === "MultiClass" || rep === "MultiLabel") {
            this.activeIndices = 1;
        } else {
            this.activeIndices = [];
        }
        this.viewerWindowContext.viewState?.resetDrawToggles();
    }

    toggleActive(segmentationItem: SegmentationItem) {
        const key = getSegmentationKey(segmentationItem.segmentation);
        if (this.activeSegmentationKey() === key) {
            this.segmentationItem = undefined;
            this.activeIndices = [];
            this.viewerWindowContext.viewState?.resetDrawToggles();
            return;
        }

        this.activateSegmentationItem(segmentationItem);
    }

    /** A canvas the size of the current segmentation's plane, for one stroke. */
    getCtx(): CanvasRenderingContext2D {
        const item = this.segmentationItem;
        if (!item) return this.image.getDrawingCtx();
        const plane = segmentationPlaneSize(item.segmentation, this.image);
        return this.image.getDrawingCtx(plane.width, plane.height);
    }

    /** Writes one stroke into the current segmentation on slice `index`. */
    async draw(
        ctx: CanvasRenderingContext2D,
        mode: "paint" | "erase",
        index: number,
    ): Promise<void> {
        const item = this.segmentationItem;
        if (!item) return;
        const view = this.viewerWindowContext.viewState;
        await item.draw(index, ctx.canvas, {
            paint: mode === "paint",
            dilateErode: view?.dilateErode ?? false,
            questionable: view?.questionable ?? false,
            activeIndices: this.activeIndices,
        });
    }

    canUndo(index: number): boolean {
        return (
            this.segmentationItem?.getSegmentationState(index, false)
                ?.canUndo ?? false
        );
    }

    canRedo(index: number): boolean {
        return (
            this.segmentationItem?.getSegmentationState(index, false)
                ?.canRedo ?? false
        );
    }

    /** Only segmentations that were written have a history, so an empty one is a silent no-op. */
    undo(index: number): void {
        if (this.canUndo(index)) void this.segmentationItem!.undo(index);
    }

    redo(index: number): void {
        if (this.canRedo(index)) void this.segmentationItem!.redo(index);
    }

    private static readonly ALL_FEATURES_VISIBLE = 0xffffffff >>> 0;

    getVisibleFeatureMask(segmentation: Segmentation): number {
        const key = getSegmentationKey(segmentation);
        const v = this.visibleFeatureMaskBySegmentationKey.get(key);
        return v === undefined
            ? SegmentationContext.ALL_FEATURES_VISIBLE
            : v >>> 0;
    }

    isFeatureLayerVisible(
        segmentation: Segmentation,
        featureIndex: number,
    ): boolean {
        const bit = subfeatureBit(featureIndex);
        return (this.getVisibleFeatureMask(segmentation) & bit) !== 0;
    }

    toggleFeatureLayerVisibility(
        segmentation: Segmentation,
        featureIndex: number,
    ): void {
        const key = getSegmentationKey(segmentation);
        const cur = this.getVisibleFeatureMask(segmentation) >>> 0;
        const bit = subfeatureBit(featureIndex);
        this.visibleFeatureMaskBySegmentationKey.set(key, (cur ^ bit) >>> 0);
    }
}
