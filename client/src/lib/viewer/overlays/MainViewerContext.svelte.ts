import type { Line } from "$lib/layers/distanceLines.svelte";
import { LayerSelection } from "$lib/layers/layerSelection.svelte";
import { toggleInSet, type Color } from "$lib/utils";
import {
    getImageUiPref,
    readOpacity,
    setImageUiPref,
    writeOpacity,
} from "$lib/viewer/imageUiPrefs";
import {
    getSegmentationKey,
    SegmentationContext,
    type Segmentation,
} from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
import {
    getBaseUniforms,
    getSegmentationOverlayUniforms,
} from "$lib/webgl/imageRenderer";
import { BinaryMask } from "$lib/webgl/mask.svelte";
import { SegmentationItem } from "$lib/webgl/segmentationItem.svelte";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import type { RenderTarget } from "$lib/webgl/types";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import type { ViewerWindowContext } from "../../viewer-window/viewerWindowContext.svelte";
import type { ObjectMove } from "../tools/moveObject";
import type { Overlay } from "../viewer-utils";
import type { ViewerContext } from "../viewerContext.svelte";
import { colors } from "./colors";

export class MainViewerContext implements Overlay {
    private featureColors = new SvelteMap<string, Color>();

    public readonly applyConnectedComponents =
        new SvelteSet<SegmentationItem>();
    /** Segmentation keys for which reference-masking is turned off (default: on). */
    public readonly skipMasking = new SvelteSet<string>();
    public renderOutline = $state(false);
    public alpha = $state(1.0);
    public highlightedFeatureIndex = $state<number | undefined>(undefined);
    public highlightedSegmentationItem: SegmentationItem | undefined =
        $state(undefined);
    public readonly selection = new LayerSelection();
    /** The lines whose eye is closed in this viewport. */
    public readonly hidden = new SvelteSet<Line>();
    /** The registrations, by id, whose eye is open in this viewport; none at first. */
    public readonly shownPointsets = new SvelteSet<number>();
    /** The Cursor's move or reshape in progress in this viewport; null when there is none. */
    public move: ObjectMove | null = null;
    public readonly segmentationContext: SegmentationContext;

    constructor(
        public readonly instanceId: string,
        public readonly axis: number,
        public readonly viewerWindowContext: ViewerWindowContext,
        public readonly image: AbstractImage,
    ) {
        this.segmentationContext = new SegmentationContext(
            instanceId,
            axis,
            viewerWindowContext,
            image,
            this.selection,
        );
        for (const key of this.loadSkipMaskingKeys()) {
            this.skipMasking.add(key);
        }
        this.alpha = readOpacity(instanceId);
    }

    isMaskingApplied(segmentation: Segmentation): boolean {
        return !this.skipMasking.has(getSegmentationKey(segmentation));
    }

    toggleMasking(segmentation: SegmentationItem) {
        toggleInSet(
            this.skipMasking,
            getSegmentationKey(segmentation.segmentation),
        );
        setImageUiPref(this.instanceId, "skipMasking", [...this.skipMasking]);
    }

    /** Saves this image's opacity; the slider calls it when a drag ends. */
    saveOpacity(): void {
        writeOpacity(this.instanceId, this.alpha);
    }

    private loadSkipMaskingKeys(): string[] {
        const stored = getImageUiPref<unknown>(
            this.instanceId,
            "skipMasking",
            [],
        );
        if (!Array.isArray(stored)) return [];
        return stored.filter((key): key is string => typeof key === "string");
    }

    toggleConnectedComponents(segmentationItem: SegmentationItem) {
        toggleInSet(this.applyConnectedComponents, segmentationItem);
    }

    setFeatureColor(segmentation: Segmentation, color: Color) {
        this.featureColors.set(getSegmentationKey(segmentation), color);
    }

    /** The colour this segmentation already has, without giving it one, so it can be read in a derived. */
    assignedFeatureColor(segmentation: Segmentation): Color | undefined {
        return this.featureColors.get(getSegmentationKey(segmentation));
    }

    private _colorIndex = 0;
    getFeatureColor(segmentation: Segmentation): Color {
        let color = this.featureColors.get(getSegmentationKey(segmentation));
        if (!color) {
            color = colors[this._colorIndex++ % colors.length];
            this.setFeatureColor(segmentation, color);
        }
        return color;
    }

    private renderSegmentation(
        segmentation: Segmentation,
        index: number,
        renderTarget: RenderTarget,
        viewerContext: ViewerContext,
        uniforms: any,
    ) {
        const segmentationItem =
            this.segmentationContext.getSegmentationItem(segmentation);
        const mask = segmentationItem.getMask(index);
        if (!mask) return;

        uniforms.u_color = this.getFeatureColor(segmentation).map(
            (c) => c / 255,
        );
        uniforms.u_threshold =
            segmentationItem.threshold ?? segmentation.threshold ?? 0.5;

        if (this.highlightedSegmentationItem == segmentationItem) {
            uniforms.u_highlighted_feature_index =
                this.highlightedFeatureIndex ?? 0;
        } else {
            uniforms.u_highlighted_feature_index = 0;
        }

        uniforms.u_visible_feature_mask =
            this.segmentationContext.getVisibleFeatureMask(segmentation) >>> 0;

        // Apply masking if enabled for this segmentation item
        uniforms.u_has_mask = false;
        uniforms.u_mask = null;
        uniforms.u_mask_bitmask = 0;
        const applyMask = this.isMaskingApplied(segmentation);
        if (
            applyMask &&
            segmentation.annotation_type === "grader_segmentation" &&
            segmentation.reference_segmentation_id
        ) {
            const referenceSegmentationItem =
                this.segmentationContext.getSegmentationItemById(
                    segmentation.reference_segmentation_id,
                );
            if (referenceSegmentationItem) {
                const referenceMask = referenceSegmentationItem.getMask(index);
                if (referenceMask instanceof BinaryMask) {
                    uniforms.u_has_mask = true;
                    uniforms.u_mask = referenceMask.bitMaskTexture.texture;
                    uniforms.u_mask_bitmask =
                        referenceMask.bitMaskTexture.bitmask;
                }
            }
        }

        const overlayUniforms = getSegmentationOverlayUniforms(
            viewerContext,
            segmentation,
        );
        const multiClassOpacity =
            segmentation.data_representation === "MultiClass"
                ? {
                      u_multi_active_alpha: 1,
                      u_multi_inactive_alpha:
                          this.segmentationContext.multiClassInactiveAlpha,
                  }
                : {};
        const renderUniforms = {
            ...uniforms,
            ...overlayUniforms,
            ...multiClassOpacity,
            u_show_seg_bounds: segmentation.image_projection_matrix != null,
        };

        if (this.applyConnectedComponents.has(segmentationItem)) {
            (mask as BinaryMask).renderConnectedComponents(
                renderTarget,
                renderUniforms,
            );
        } else {
            mask.render(renderTarget, renderUniforms);
        }
    }

    repaint(viewerContext: ViewerContext, renderTarget: RenderTarget) {
        const { index, hideOverlays } = viewerContext;
        if (hideOverlays) {
            return;
        }

        const baseUniforms = getBaseUniforms(viewerContext);
        const uniforms = {
            ...baseUniforms,
            u_threshold: 0.5,
            u_alpha: this.alpha,
            u_outline: this.renderOutline,
            activeIndices: this.segmentationContext.activeIndices,
            u_is_drawing: this.segmentationContext.isDrawing,
        };

        // Render grader segmentations
        for (const segmentation of this.segmentationContext
            .visibleGraderSegmentations) {
            this.renderSegmentation(
                segmentation,
                index,
                renderTarget,
                viewerContext,
                uniforms,
            );
        }

        // Render model segmentations
        for (const segmentation of this.segmentationContext
            .visibleModelSegmentations) {
            this.renderSegmentation(
                segmentation,
                index,
                renderTarget,
                viewerContext,
                uniforms,
            );
        }
    }
}
