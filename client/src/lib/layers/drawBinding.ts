import type { Segmentation } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
import type { SegmentMethod } from "$lib/workspace/tools/registry";

/** What the options bar names for a viewport, and why Segment can't write there; a null reason means it can. */
export interface DrawTarget {
    /** Null when the viewport has no segmentation selected. */
    name: { segmentation: string; feature: string | null } | null;
    /** A one-class segmentation's colour for the bar's chip; null for a class mask, or before it has a colour. */
    color: string | null;
    /** The segmentation's type, which decides what Segment can do with it; null without one. */
    representation: Segmentation["data_representation"] | null;
    reason: string | null;
}

/** Why Enhance can't be chosen, or can't draw, on any other type. */
export const ENHANCE_ONLY = "Enhance works on probability segmentations only";

/** The viewport's selected segmentation and whether Segment can write into it with this method. */
export function drawBinding(input: {
    /** The viewport's number, from 1. */
    viewport: number;
    segmentation: Segmentation | null;
    /** The segmentation's colour as hex, when it has one. */
    color: string | null;
    activeIndices: number | number[];
    method: SegmentMethod;
    canEdit: (segmentation: Segmentation) => boolean;
}): DrawTarget {
    const s = input.segmentation;
    if (!s)
        return {
            name: null,
            color: null,
            representation: null,
            reason: `Viewport ${input.viewport} has nothing to paint into. Choose one in the list, or press I over a mask`,
        };
    const name = {
        segmentation: s.feature.name,
        feature: featureName(s, input.activeIndices),
    };
    const representation = s.data_representation;
    const color =
        representation === "MultiClass" || representation === "MultiLabel"
            ? null
            : input.color;
    const target = { name, color, representation };
    if (s.annotation_type === "model_segmentation")
        return {
            ...target,
            reason: "This model segmentation can't be edited. Duplicate it to edit.",
        };
    if (!input.canEdit(s))
        return {
            ...target,
            reason: "Another grader's segmentation can't be edited. Duplicate it to edit.",
        };
    if (input.method === "enhance" && representation !== "Probability")
        return { ...target, reason: ENHANCE_ONLY };
    return { ...target, reason: null };
}

/** The class a MultiClass or MultiLabel segmentation draws; null for a one-class segmentation. */
function featureName(
    segmentation: Segmentation,
    active: number | number[],
): string | null {
    const indices = Array.isArray(active) ? active : [active];
    const names = (segmentation.feature.subfeatures ?? [])
        .filter((f) => indices.includes(f.index))
        .map((f) => f.name);
    return names.length ? names.join(", ") : null;
}
